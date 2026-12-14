/**
 * E.148, Fase 2 — prueba local de «Conectar con Mercado Pago» (OAuth) en sandbox.
 *
 * Se corre a mano, en la terminal del responsable:  npx tsx scripts/mp-oauth-poc.ts
 *
 * - Lee MP_OAUTH_CLIENT_ID, MP_OAUTH_CLIENT_SECRET y MP_OAUTH_REDIRECT_URI de `.env.local`
 *   (los carga el responsable; nunca van al repositorio ni a la conversación).
 * - Muestra el enlace de autorización (con `state` y PKCE S256). Se abre en una ventana
 *   privada y se acepta con el VENDEDOR DE PRUEBA.
 * - Pide pegar la dirección completa a la que volvió Mercado Pago, canjea el código con
 *   `test_token: true`, prueba renovar el token y si el `refresh_token` viejo sigue sirviendo.
 * - NO guarda nada en la base ni en archivos, y NO imprime tokens ni secretos: solo datos
 *   no sensibles (id de usuario, permisos, vigencias, prefijos). Al terminar, los tokens se
 *   descartan.
 *
 * Fase 2b (con `--cobro` o `--cobro-usr`). El endpoint de diagnóstico se RETIRÓ (8.197): para
 * retomarla hay que volver a publicarlo, con autorización. Resultados en el plan, §2.2.
 * - renueva también con `test_token: true`, para ver si conserva el modo prueba;
 * - con el token conectado crea un cobro de prueba de $10. Su aviso va al endpoint temporal
 *   `/api/payments/mp/oauth/diagnostic?run=…` (tiene que estar publicado) y el script
 *   muestra el enlace para pagarlo con el COMPRADOR DE PRUEBA.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const CLIENT_ID = process.env.MP_OAUTH_CLIENT_ID?.trim();
const CLIENT_SECRET = process.env.MP_OAUTH_CLIENT_SECRET?.trim();
const REDIRECT_URI = process.env.MP_OAUTH_REDIRECT_URI?.trim();
const USE_PKCE = process.env.MP_OAUTH_PKCE?.trim() !== "false";
// --cobro-usr: el cobro se crea con las credenciales APP_USR del VENDEDOR DE PRUEBA (las que
// devuelve la renovación sin test_token) y se paga en el checkout normal con el comprador de
// prueba. Es lo que Mercado Pago indica para probar con usuarios de prueba; no mueve dinero
// real. Antes de crear el cobro se verifica que el token sea de un usuario de prueba.
const WITH_USR = process.argv.includes("--cobro-usr");
const WITH_CHARGE = WITH_USR || process.argv.includes("--cobro");
const DIAG_URL = "https://tuhotel.app/api/payments/mp/oauth/diagnostic";

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  user_id?: number;
  live_mode?: boolean;
  public_key?: string;
  error?: string;
  message?: string;
};

const base64url = (buf: Buffer) => buf.toString("base64url");

/** Prefijo del token sin revelarlo: «APP_USR-…» o «TEST-…». */
function prefix(token: string | undefined): string {
  if (!token) return "(no vino)";
  const dash = token.indexOf("-");
  return dash > 0 ? `${token.slice(0, dash)}-…` : "(formato desconocido)";
}

/** Resumen sin secretos de una respuesta de /oauth/token. */
function summary(res: TokenResponse) {
  return {
    error: res.error ?? null,
    mensaje: res.message ?? null,
    user_id: res.user_id ?? null,
    scope: res.scope ?? null,
    live_mode: res.live_mode ?? null,
    expires_in_dias: res.expires_in ? Math.round(res.expires_in / 86400) : null,
    access_token: prefix(res.access_token),
    refresh_token: res.refresh_token ? "sí vino" : "no vino",
    public_key: res.public_key ? prefix(res.public_key) : "no vino",
  };
}

async function postToken(body: Record<string, unknown>): Promise<{ status: number; data: TokenResponse }> {
  const response = await fetch("https://api.mercadopago.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as TokenResponse;
  return { status: response.status, data };
}

async function main() {
  const missing = [
    ["MP_OAUTH_CLIENT_ID", CLIENT_ID],
    ["MP_OAUTH_CLIENT_SECRET", CLIENT_SECRET],
    ["MP_OAUTH_REDIRECT_URI", REDIRECT_URI],
  ].filter(([, v]) => !v);
  if (missing.length > 0) {
    console.error(`Faltan en .env.local: ${missing.map(([k]) => k).join(", ")}`);
    process.exit(1);
  }

  const state = base64url(randomBytes(24));
  const verifier = base64url(randomBytes(48)); // 64 caracteres (43–128)
  const challenge = base64url(createHash("sha256").update(verifier).digest());

  const auth = new URL("https://auth.mercadopago.com/authorization");
  auth.searchParams.set("client_id", CLIENT_ID!);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("platform_id", "mp");
  auth.searchParams.set("state", state);
  auth.searchParams.set("redirect_uri", REDIRECT_URI!);
  if (USE_PKCE) {
    auth.searchParams.set("code_challenge", challenge);
    auth.searchParams.set("code_challenge_method", "S256");
  }

  console.log("\n1) Abrí este enlace en una ventana PRIVADA e iniciá sesión con el VENDEDOR DE PRUEBA:\n");
  console.log(auth.toString());
  console.log("\n2) Aceptá la autorización. Mercado Pago te va a mandar a la dirección de retorno");
  console.log("   (puede mostrar una página de error de tuhotel: no importa).");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const back = (await rl.question("\n3) Pegá acá la dirección COMPLETA de la barra y apretá Enter:\n> ")).trim();
  rl.close();

  let returned: URL;
  try {
    returned = new URL(back);
  } catch {
    console.error("Eso no es una dirección válida.");
    process.exit(1);
  }
  if (returned.searchParams.get("state") !== state) {
    console.error("El «state» no coincide: se descarta (posible respuesta ajena o vieja).");
    process.exit(1);
  }
  const code = returned.searchParams.get("code");
  if (!code) {
    console.error(`Mercado Pago no devolvió código. Error: ${returned.searchParams.get("error") ?? "(sin detalle)"}`);
    process.exit(1);
  }

  const results: Record<string, unknown> = { pkce: USE_PKCE, redirect_uri: REDIRECT_URI };

  // Canje del código (sandbox: test_token).
  const exchange = await postToken({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    test_token: true,
    ...(USE_PKCE ? { code_verifier: verifier } : {}),
  });
  results.canje = { http: exchange.status, ...summary(exchange.data) };

  // El mismo código por segunda vez: debería rechazarse (uso único).
  const reuse = await postToken({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    test_token: true,
    ...(USE_PKCE ? { code_verifier: verifier } : {}),
  });
  results.codigo_reusado = { http: reuse.status, error: reuse.data.error ?? null };

  const firstRefresh = exchange.data.refresh_token;
  // El refresh_token más reciente que devolvió Mercado Pago (para la Fase 2b).
  let latestRefresh: string | undefined = firstRefresh;
  // Token de la última renovación SIN test_token (APP_USR), para --cobro-usr.
  let lastPlainAccess: string | undefined;
  if (exchange.data.access_token) {
    // ¿A quién pertenece el token? Solo el id y si es usuario de prueba.
    const me = await fetch("https://api.mercadopago.com/users/me", {
      headers: { Authorization: `Bearer ${exchange.data.access_token}` },
    });
    const meData = (await me.json().catch(() => ({}))) as { id?: number; tags?: string[]; site_id?: string };
    results.users_me = {
      http: me.status,
      id: meData.id ?? null,
      site_id: meData.site_id ?? null,
      es_usuario_de_prueba: Array.isArray(meData.tags) ? meData.tags.includes("test_user") : null,
    };
  }

  if (firstRefresh) {
    const refreshed = await postToken({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: firstRefresh,
    });
    if (refreshed.data.refresh_token) latestRefresh = refreshed.data.refresh_token;
    results.renovacion = {
      http: refreshed.status,
      ...summary(refreshed.data),
      refresh_token_nuevo_distinto: refreshed.data.refresh_token
        ? refreshed.data.refresh_token !== firstRefresh
        : null,
    };

    // ¿El refresh_token viejo sigue sirviendo? (la documentación se contradice)
    const oldAgain = await postToken({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: firstRefresh,
    });
    if (oldAgain.data.refresh_token) latestRefresh = oldAgain.data.refresh_token;
    lastPlainAccess = oldAgain.data.access_token;
    results.refresh_viejo_reusado = { http: oldAgain.status, error: oldAgain.data.error ?? null };
  } else {
    results.renovacion = "sin refresh_token: revisar el permiso offline_access de la aplicación";
  }

  let chargeLink: string | null = null;
  let latestTestAccess: string | undefined;
  let usrAccess: string | undefined;
  if (WITH_USR) {
    // La última renovación (sin test_token) es la vigente: su token es APP_USR.
    const candidate = lastPlainAccess;
    if (candidate) {
      const me = await fetch("https://api.mercadopago.com/users/me", {
        headers: { Authorization: `Bearer ${candidate}` },
      });
      const meData = (await me.json().catch(() => ({}))) as { id?: number; tags?: string[] };
      const isTest = Array.isArray(meData.tags) && meData.tags.includes("test_user");
      results.token_app_usr = { http: me.status, id: meData.id ?? null, es_usuario_de_prueba: isTest };
      if (isTest) usrAccess = candidate;
      else results.cobro_de_prueba = "NO se creó: el token APP_USR no es de un usuario de prueba";
    }
  }
  if (WITH_CHARGE && !WITH_USR) {
    // Renovación pidiendo explícitamente el modo prueba, con el refresh más reciente.
    if (latestRefresh) {
      const testRefresh = await postToken({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: latestRefresh,
        test_token: true,
      });
      if (testRefresh.data.access_token) latestTestAccess = testRefresh.data.access_token;
      results.renovacion_con_test_token = {
        http: testRefresh.status,
        error: testRefresh.data.error ?? null,
        live_mode: testRefresh.data.live_mode ?? null,
        access_token: prefix(testRefresh.data.access_token),
      };
    }

  }
  if (WITH_CHARGE) {
    // Cobro de prueba con el ÚLTIMO token: cada renovación anula el anterior
    // (verificado: el del canje dio 401 «invalid access token» después de renovar).
    const sellerToken = WITH_USR ? usrAccess : latestTestAccess;
    if (sellerToken) {
      const run = base64url(randomBytes(9));
      const pref = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: { Authorization: `Bearer ${sellerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ title: "Prueba E.148 Fase 2b", quantity: 1, unit_price: 10, currency_id: "ARS" }],
          external_reference: `E148-2B-${run}`,
          notification_url: `${DIAG_URL}?run=${run}`,
        }),
      });
      const prefData = (await pref.json().catch(() => ({}))) as {
        id?: string;
        init_point?: string;
        sandbox_init_point?: string;
        message?: string;
      };
      results.cobro_de_prueba = {
        http: pref.status,
        error: pref.ok ? null : (prefData.message ?? "sin detalle"),
        run,
      };
      chargeLink = WITH_USR
        ? (prefData.init_point ?? null)
        : (prefData.sandbox_init_point ?? prefData.init_point ?? null);
    }
  }

  console.log("\nResultado (sin tokens ni secretos; podés compartirlo):\n");
  console.log(JSON.stringify(results, null, 2));
  if (chargeLink) {
    console.log("\n4) Pagá este cobro de prueba ($10) en una ventana PRIVADA, con el COMPRADOR DE PRUEBA");
    console.log("   y una tarjeta de prueba (titular APRO). Después avisale al asistente el valor de «run»:\n");
    console.log(chargeLink);
  }
  console.log("\nLos tokens obtenidos se descartan al terminar. Podés desautorizar la aplicación desde el vendedor de prueba.");
}

main().catch((error) => {
  console.error("Falló la prueba:", error instanceof Error ? error.message : error);
  process.exit(1);
});
