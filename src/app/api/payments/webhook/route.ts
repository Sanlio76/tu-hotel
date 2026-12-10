import { NextResponse, type NextRequest } from "next/server";

import { verifyWebhookSignature } from "@/lib/payments";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Webhook de Mercado Pago. Recibe la notificación de un pago y, si está
 * aprobado, confirma la reserva y registra el pago (idempotente).
 *
 * Seguridad:
 *  - El código de reserva viaja en el query string (se fija al crear la
 *    preferencia en `initiateWebPayment`); el id del pago en el body.
 *  - Si la cuenta tiene `webhook_secret`, se exige la firma `x-signature`.
 *  - Además, el pago se consulta a la API de Mercado Pago y se valida que su
 *    `external_reference` sea el código de la reserva.
 *  - El importe debe cubrir el total; un pago parcial no confirma.
 */
export async function POST(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const dataIdParam = url.searchParams.get("data.id") ?? "";
  const queryType = url.searchParams.get("type") ?? "";

  const body = (await request.json().catch(() => null)) as {
    type?: string;
    action?: string;
    data?: { id?: string };
    id?: string;
  } | null;

  const paymentId = dataIdParam || body?.data?.id || body?.id || null;
  const type = body?.type || queryType;

  // Otros eventos (p. ej. merchant_order) no confirman reservas.
  if (type && type !== "payment") {
    return NextResponse.json({ ok: true, ignored: type });
  }

  if (!code || !paymentId) {
    return NextResponse.json({ ok: false, error: "faltan datos" }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: booking } = await admin
    .from("bookings")
    .select("id, hotel_id, status, total_cents")
    .eq("code", code)
    .maybeSingle();

  if (!booking || booking.status !== "pending") {
    // Idempotente: si no existe o ya se procesó, no hacemos nada.
    return NextResponse.json({ ok: true });
  }

  const { data: account } = await admin
    .from("hotel_payment_accounts")
    .select("access_token, webhook_secret")
    .eq("hotel_id", booking.hotel_id)
    .maybeSingle();

  if (!account?.access_token) {
    return NextResponse.json({ ok: false, error: "sin cuenta de cobro" }, { status: 500 });
  }

  if (account.webhook_secret) {
    const valid = await verifyWebhookSignature({
      secret: account.webhook_secret,
      xSignature: request.headers.get("x-signature"),
      xRequestId: request.headers.get("x-request-id"),
      dataId: paymentId,
    });
    if (!valid) {
      return NextResponse.json({ ok: false, error: "firma inválida" }, { status: 401 });
    }
  } else {
    // Sin clave configurada no se puede verificar la firma; igual se valida el
    // pago contra la API. Se avisa para que el hotel cargue la clave.
    console.warn(
      "Webhook de Mercado Pago sin clave secreta configurada; se valida solo contra la API.",
    );
  }

  let payment: {
    status?: string;
    external_reference?: string;
    transaction_amount?: number;
  };
  try {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${account.access_token}` },
    });
    if (!res.ok) throw new Error(`Mercado Pago ${res.status}`);
    payment = (await res.json()) as typeof payment;
  } catch {
    return NextResponse.json({ ok: false, error: "no se pudo consultar el pago" }, { status: 500 });
  }

  // El pago debe estar aprobado y corresponder a esta reserva.
  if (payment.status !== "approved" || payment.external_reference !== code) {
    return NextResponse.json({ ok: true });
  }

  const amountCents = Math.round(Number(payment.transaction_amount ?? 0) * 100);

  if (amountCents < booking.total_cents) {
    console.warn(
      `Pago ${paymentId} por ${amountCents} no cubre el total ${booking.total_cents} de ${code}.`,
    );
    return NextResponse.json({ ok: true, ignored: "importe insuficiente" });
  }

  const { error } = await admin.rpc("confirm_web_payment", {
    p_booking_id: booking.id,
    p_amount_cents: amountCents,
    p_payment_id: paymentId,
  });

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
