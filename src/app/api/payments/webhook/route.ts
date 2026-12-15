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

  // El código es único POR hotel: si la preferencia trae el hotel (flujos
  // nuevos), se filtra por él para no confundir reservas con el mismo código
  // en hoteles distintos. Sin el parámetro, se mantiene el comportamiento
  // anterior (las preferencias ya creadas siguen confirmando).
  const hotelParam = url.searchParams.get("hotel") ?? "";
  const bookingQuery = admin
    .from("bookings")
    .select("id, hotel_id, status, total_cents, deposit_cents")
    .eq("code", code);
  const { data: booking } = await (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(hotelParam)
      ? bookingQuery.eq("hotel_id", hotelParam)
      : bookingQuery
  ).maybeSingle();

  if (!booking || booking.status !== "pending") {
    // Idempotente: si no existe o ya se procesó, no hacemos nada.
    return NextResponse.json({ ok: true });
  }

  const { data: account } = await admin
    .from("hotel_payment_accounts")
    .select("sandbox, connection")
    .eq("hotel_id", booking.hotel_id)
    .maybeSingle();

  // Token y clave viven cifrados en Vault: solo service_role los descifra.
  const { data: secretsData, error: secretsError } = await admin.rpc(
    "payment_account_secrets",
    { p_hotel_id: booking.hotel_id },
  );
  if (secretsError) {
    console.error("No se pudieron leer los secretos de cobro:", secretsError.message);
  }
  const secrets = (Array.isArray(secretsData)
    ? secretsData[0]
    : secretsData) as
    | { access_token?: string | null; webhook_secret?: string | null }
    | undefined;
  const accessToken = secrets?.access_token ?? null;
  const webhookSecret = secrets?.webhook_secret ?? null;

  if (!account || !accessToken) {
    return NextResponse.json({ ok: false, error: "sin cuenta de cobro" }, { status: 500 });
  }

  const isSandbox = Boolean(account.sandbox);

  // Fuera de sandbox la firma es obligatoria: sin clave no se confirma nada.
  if (!isSandbox && !webhookSecret) {
    console.error(
      "Webhook de Mercado Pago en producción sin clave secreta configurada; se rechaza.",
    );
    return NextResponse.json({ ok: false, error: "firma no configurada" }, { status: 401 });
  }

  if (webhookSecret) {
    const valid = await verifyWebhookSignature({
      secret: webhookSecret,
      xSignature: request.headers.get("x-signature"),
      xRequestId: request.headers.get("x-request-id"),
      dataId: paymentId,
    });
    if (!valid) {
      return NextResponse.json({ ok: false, error: "firma inválida" }, { status: 401 });
    }
  } else {
    // Sandbox sin clave: se valida igual el pago contra la API (aviso en log).
    console.warn(
      "Webhook de Mercado Pago sandbox sin clave secreta; se valida solo contra la API.",
    );
  }

  let payment: {
    status?: string;
    external_reference?: string;
    transaction_amount?: number;
  };
  try {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      // Permiso de una cuenta conectada revocado (E.148, Fase 4): «Hay que reconectar». La reserva
      // queda pendiente; no se confirma sola.
      if (account.connection === "oauth" && (res.status === 401 || res.status === 403)) {
        await admin.rpc("mark_mp_reconnect", {
          p_hotel_id: booking.hotel_id,
          p_reason: "Mercado Pago rechazó el permiso al verificar un pago",
        });
      }
      throw new Error(`Mercado Pago ${res.status}`);
    }
    payment = (await res.json()) as typeof payment;
  } catch {
    return NextResponse.json({ ok: false, error: "no se pudo consultar el pago" }, { status: 500 });
  }

  // El pago debe estar aprobado y corresponder a esta reserva.
  if (payment.status !== "approved" || payment.external_reference !== code) {
    return NextResponse.json({ ok: true });
  }

  const amountCents = Math.round(Number(payment.transaction_amount ?? 0) * 100);

  const expectedCents = booking.deposit_cents ?? booking.total_cents;
  if (amountCents < expectedCents) {
    console.warn(
      `Pago ${paymentId} por ${amountCents} no cubre la seña esperada ${expectedCents} de ${code}.`,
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
