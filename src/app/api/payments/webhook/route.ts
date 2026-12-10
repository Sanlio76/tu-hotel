import { NextResponse, type NextRequest } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Webhook de Mercado Pago. Recibe la notificación de un pago y, si está
 * aprobado, confirma la reserva y registra el pago (idempotente).
 *
 * El código de reserva viaja en el query string (se fija al crear la
 * preferencia en `initiateWebPayment`), y el id del pago en el body.
 *
 * TODO(producción): verificar la firma de Mercado Pago (`x-signature` /
 * `x-request-id`) antes de confiar en la notificación.
 */
export async function POST(request: NextRequest) {
  const code = new URL(request.url).searchParams.get("code") ?? "";
  const body = (await request.json().catch(() => null)) as {
    type?: string;
    data?: { id?: string };
    id?: string;
  } | null;

  const paymentId = body?.data?.id ?? body?.id ?? null;

  if (!code || !paymentId) {
    return NextResponse.json({ ok: false, error: "faltan datos" }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: booking } = await admin
    .from("bookings")
    .select("id, hotel_id, status")
    .eq("code", code)
    .maybeSingle();

  if (!booking || booking.status !== "pending") {
    // Idempotente: si no existe o ya se procesó, no hacemos nada.
    return NextResponse.json({ ok: true });
  }

  const { data: account } = await admin
    .from("hotel_payment_accounts")
    .select("access_token")
    .eq("hotel_id", booking.hotel_id)
    .maybeSingle();

  if (!account?.access_token) {
    return NextResponse.json({ ok: false, error: "sin cuenta de cobro" }, { status: 500 });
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
