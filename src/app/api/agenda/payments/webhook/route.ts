import { NextResponse, type NextRequest } from "next/server";

import {
  platformMpAccessToken,
  platformMpWebhookSecret,
} from "@/lib/agenda/platform-payments";
import { verifyWebhookSignature } from "@/lib/payments";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Webhook de Mercado Pago de la PLATAFORMA (anunciantes de Agenda), separado
 * del webhook de los hoteles. Seguridad (mismo criterio):
 *  - Firma `x-signature` OBLIGATORIA con PLATFORM_MP_WEBHOOK_SECRET.
 *  - El pago se consulta a la API de MP y se valida external_reference = id
 *    de la orden y monto exacto contra el copiado al crearla.
 *  - Idempotente: la confirmación vive en la RPC confirm_agenda_payment.
 */
export async function POST(request: NextRequest) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get("order") ?? "";
  const dataIdParam = url.searchParams.get("data.id") ?? "";
  const queryType = url.searchParams.get("type") ?? "";

  const body = (await request.json().catch(() => null)) as {
    type?: string;
    data?: { id?: string };
    id?: string;
  } | null;

  const paymentId = dataIdParam || body?.data?.id || body?.id || null;
  const type = body?.type || queryType;

  if (type && type !== "payment") {
    return NextResponse.json({ ok: true, ignored: type });
  }

  if (!orderId || !paymentId) {
    return NextResponse.json(
      { ok: false, error: "faltan datos" },
      { status: 400 },
    );
  }

  const secret = platformMpWebhookSecret();
  if (!secret) {
    console.error(
      "Webhook de Agenda sin PLATFORM_MP_WEBHOOK_SECRET configurado; se rechaza.",
    );
    return NextResponse.json(
      { ok: false, error: "firma no configurada" },
      { status: 500 },
    );
  }

  const valid = await verifyWebhookSignature({
    secret,
    xSignature: request.headers.get("x-signature"),
    xRequestId: request.headers.get("x-request-id"),
    dataId: paymentId,
  });
  if (!valid) {
    return NextResponse.json(
      { ok: false, error: "firma inválida" },
      { status: 401 },
    );
  }

  const accessToken = platformMpAccessToken();
  if (!accessToken) {
    return NextResponse.json(
      { ok: false, error: "sin cuenta de cobro" },
      { status: 500 },
    );
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("agenda_orders")
    .select("id, status, amount_cents")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.status !== "pending") {
    // Idempotente: inexistente o ya procesada.
    return NextResponse.json({ ok: true });
  }

  let payment: {
    status?: string;
    external_reference?: string;
    transaction_amount?: number;
  };
  try {
    const res = await fetch(
      `https://api.mercadopago.com/v1/payments/${paymentId}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw new Error(`Mercado Pago ${res.status}`);
    payment = (await res.json()) as typeof payment;
  } catch {
    return NextResponse.json(
      { ok: false, error: "no se pudo consultar el pago" },
      { status: 500 },
    );
  }

  if (payment.status !== "approved" || payment.external_reference !== orderId) {
    return NextResponse.json({ ok: true });
  }

  const amountCents = Math.round(Number(payment.transaction_amount ?? 0) * 100);
  if (amountCents !== order.amount_cents) {
    console.warn(
      `Pago de Agenda ${paymentId} por ${amountCents} no coincide con la orden ${orderId} (${order.amount_cents}).`,
    );
    return NextResponse.json({ ok: true, ignored: "monto distinto" });
  }

  const { error } = await admin.rpc("confirm_agenda_payment", {
    p_order_id: orderId,
    p_payment_id: paymentId,
    p_amount_cents: amountCents,
  });
  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
