import { NextResponse, type NextRequest } from "next/server";

import { verifyWebhookSignature } from "@/lib/payments";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * TEMPORAL — E.148, Fase 2b (diagnóstico de «Conectar con Mercado Pago»).
 * Se retira al terminar la prueba.
 *
 * Recibe los avisos de Mercado Pago de un vendedor de prueba conectado por OAuth y
 * anota en la auditoría SOLO datos no sensibles:
 *  - el tipo de aviso, la acción, el id del recurso y el usuario vendedor;
 *  - si trae firma `x-signature` y si valida con la clave del webhook de la
 *    aplicación de la plataforma (`MP_OAUTH_WEBHOOK_SECRET`, secreto del Worker).
 * Nunca guarda la firma, la clave, tokens ni el cuerpo completo.
 *
 * No confirma reservas ni registra pagos.
 * - Responde 200 para que Mercado Pago no reintente.
 * - Como la auditoría no se borra, anota como máximo 20 avisos por día.
 */
const MAX_PER_DAY = 20;

export async function POST(request: NextRequest) {
  const url = new URL(request.url);
  const body = (await request.json().catch(() => null)) as {
    type?: string;
    topic?: string;
    action?: string;
    live_mode?: boolean;
    user_id?: number | string;
    data?: { id?: string | number };
    id?: string | number;
  } | null;

  const dataId = String(url.searchParams.get("data.id") ?? body?.data?.id ?? body?.id ?? "");
  const xSignature = request.headers.get("x-signature");
  const xRequestId = request.headers.get("x-request-id");
  const secret = process.env.MP_OAUTH_WEBHOOK_SECRET?.trim() ?? "";

  let signatureValid: boolean | null = null;
  if (secret && xSignature && dataId) {
    signatureValid = await verifyWebhookSignature({ secret, xSignature, xRequestId, dataId });
  }

  const admin = createAdminClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("action", "mp_oauth_diagnostic")
    .gte("created_at", since);

  if ((count ?? 0) < MAX_PER_DAY) {
    await admin.from("audit_log").insert({
      hotel_id: null,
      actor_user_id: null,
      action: "mp_oauth_diagnostic",
      entity: "mp_webhook",
      entity_id: dataId ? dataId.slice(0, 40) : null,
      detail: {
        run: (url.searchParams.get("run") ?? "").slice(0, 40) || null,
        type: (body?.type ?? url.searchParams.get("type") ?? body?.topic ?? url.searchParams.get("topic") ?? "")
          .toString()
          .slice(0, 60),
        action: (body?.action ?? "").toString().slice(0, 60),
        seller_user_id: body?.user_id != null ? String(body.user_id).slice(0, 20) : null,
        live_mode: typeof body?.live_mode === "boolean" ? body.live_mode : null,
        has_x_signature: Boolean(xSignature),
        has_x_request_id: Boolean(xRequestId),
        platform_secret_configured: Boolean(secret),
        signature_valid_with_platform_secret: signatureValid,
      },
    });
  }

  return NextResponse.json({ ok: true });
}
