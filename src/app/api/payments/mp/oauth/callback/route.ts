import { NextResponse, type NextRequest } from "next/server";

import {
  MP_OAUTH_CALLBACK_PATH,
  MP_OAUTH_COOKIE,
  exchangeCode,
  maskedMpUser,
  mpOAuthConfig,
  parseCookieValue,
  sha256Hex,
} from "@/lib/mp-oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Regreso de «Conectar con Mercado Pago» (E.148, Fase 3).
 *
 * 1. El `state` tiene que coincidir con la cookie de este navegador (la puso `startMpConnect`).
 * 2. `consume_mp_oauth_state`, con la sesión del usuario: existe, no venció, no se usó, es del
 *    mismo usuario y sigue teniendo `settings.manage`. Lo marca usado y devuelve el PKCE.
 * 3. El servidor canjea el código (el secreto de la aplicación nunca sale del servidor).
 * 4. `complete_mp_connect`, solo servidor: guarda los tokens en Vault y audita sin valores.
 * Nunca muestra ni registra tokens; los errores vuelven a Configuración → Cobros.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const denied = url.searchParams.get("error");
  const cookie = parseCookieValue(request.cookies.get(MP_OAUTH_COOKIE)?.value);

  const back = (key: "ok" | "error", message: string) => {
    const target = cookie
      ? `/dashboard/${cookie.hotelId}/settings?tab=cobros&${key}=${encodeURIComponent(message)}`
      : "/dashboard";
    const response = NextResponse.redirect(new URL(target, url.origin));
    response.cookies.set(MP_OAUTH_COOKIE, "", { path: MP_OAUTH_CALLBACK_PATH, maxAge: 0 });
    return response;
  };

  if (!cookie || !state || cookie.state !== state) {
    return back("error", "La conexión venció o no es válida. Volvé a tocar «Conectar con Mercado Pago».");
  }

  const stateHash = await sha256Hex(state);
  const supabase = await createClient();
  const { data: consumedData, error: consumeError } = await supabase.rpc("consume_mp_oauth_state", {
    p_state_hash: stateHash,
  });
  const consumed = (Array.isArray(consumedData) ? consumedData[0] : consumedData) as
    | { hotel_id: string; sandbox: boolean; code_verifier: string | null }
    | undefined;

  if (consumeError || !consumed || consumed.hotel_id !== cookie.hotelId || !consumed.code_verifier) {
    return back("error", "La conexión venció o no es válida. Volvé a tocar «Conectar con Mercado Pago».");
  }

  if (denied || !code) {
    return back("error", "No se conectó: la autorización en Mercado Pago se canceló.");
  }

  const config = mpOAuthConfig(url.origin);
  if (!config) {
    return back("error", "«Conectar con Mercado Pago» todavía no está configurado en la plataforma.");
  }

  const exchanged = await exchangeCode({
    config,
    code,
    codeVerifier: consumed.code_verifier,
    sandbox: consumed.sandbox,
  });
  if (!exchanged.ok) {
    return back("error", `No se pudo conectar: ${exchanged.reason}. Probá de nuevo.`);
  }

  const admin = createAdminClient();
  const { error: completeError } = await admin.rpc("complete_mp_connect", {
    p_state_hash: stateHash,
    p_access_token: exchanged.accessToken,
    p_refresh_token: exchanged.refreshToken,
    p_mp_user_id: exchanged.userId,
    p_expires_in: exchanged.expiresIn,
  });
  if (completeError) {
    return back("error", `No se pudo guardar la conexión: ${completeError.message}`);
  }

  return back("ok", `Mercado Pago conectado (cuenta ${maskedMpUser(exchanged.userId)}), en modo prueba`);
}
