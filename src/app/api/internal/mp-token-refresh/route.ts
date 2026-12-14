import { NextResponse, type NextRequest } from "next/server";

import { mpOAuthConfig } from "@/lib/mp-oauth";
import { runMpTokenRefresh, type RefreshAdmin } from "@/lib/mp-oauth-refresh";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Renovación diaria de los permisos de Mercado Pago (E.148, Fase 4). La llama el trabajo
 * programado del Worker (`scheduled` en `worker.ts`) con `Authorization: Bearer <secreto>`.
 * - Sin `MP_REFRESH_CRON_SECRET` configurado, no hace nada (503): el trabajo queda inactivo.
 * - Responde solo cantidades; nunca tokens.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.MP_REFRESH_CRON_SECRET?.trim() ?? "";
  if (!secret) {
    return NextResponse.json({ ok: false, error: "no configurado" }, { status: 503 });
  }
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!(await sameSecret(given, secret))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const config = mpOAuthConfig(new URL(request.url).origin);
  if (!config) {
    return NextResponse.json({ ok: false, error: "aplicación de Mercado Pago no configurada" }, { status: 503 });
  }

  try {
    const summary = await runMpTokenRefresh({
      admin: createAdminClient() as unknown as RefreshAdmin,
      config,
    });
    console.log("Renovación de Mercado Pago:", JSON.stringify(summary));
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    console.error("Renovación de Mercado Pago falló:", error instanceof Error ? error.message : "error");
    return NextResponse.json({ ok: false, error: "falló la renovación" }, { status: 500 });
  }
}

/** Comparación en tiempo constante (vía hash, para no revelar el largo). */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0 && a.length > 0;
}
