import { NextResponse, type NextRequest } from "next/server";

import { verifyWebhookSignature } from "@/lib/payments";
import { resolvePosMpAccount } from "@/lib/pos/qr-payments";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Webhook de Mercado Pago para ventas POS con QR dinámico. La cuenta que
 * cobra es la del punto (concesión) o, en su defecto, la del hotel.
 * Seguridad:
 *  - Firma x-signature obligatoria si la cuenta tiene clave; en producción
 *    (no sandbox) sin clave no se confirma nada.
 *  - El pago se consulta a la API de MP y se valida external_reference
 *    (`pos:{saleId}`) y monto exacto contra la venta.
 *  - Idempotente vía confirm_pos_qr_payment.
 */
export async function POST(request: NextRequest) {
  const url = new URL(request.url);
  const saleId = url.searchParams.get("sale") ?? "";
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
  if (!saleId || !paymentId) {
    return NextResponse.json({ ok: false, error: "faltan datos" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: sale } = await admin
    .from("pos_sales")
    .select("id, hotel_id, point_id, status, total_cents")
    .eq("id", saleId)
    .maybeSingle();
  if (!sale || sale.status !== "pending_payment") {
    // Idempotente: inexistente, ya pagada o anulada.
    return NextResponse.json({ ok: true });
  }

  const account = await resolvePosMpAccount(admin, sale.point_id, sale.hotel_id);
  if (!account) {
    return NextResponse.json({ ok: false, error: "sin cuenta de cobro" }, { status: 500 });
  }

  if (!account.sandbox && !account.webhookSecret) {
    console.error(
      "Webhook POS QR en producción sin clave secreta configurada; se rechaza.",
    );
    return NextResponse.json({ ok: false, error: "firma no configurada" }, { status: 500 });
  }

  if (account.webhookSecret) {
    const valid = await verifyWebhookSignature({
      secret: account.webhookSecret,
      xSignature: request.headers.get("x-signature"),
      xRequestId: request.headers.get("x-request-id"),
      dataId: paymentId,
    });
    if (!valid) {
      return NextResponse.json({ ok: false, error: "firma inválida" }, { status: 401 });
    }
  }

  let payment: {
    status?: string;
    external_reference?: string;
    transaction_amount?: number;
  };
  try {
    const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${account.accessToken}` },
    });
    if (!res.ok) throw new Error(`Mercado Pago ${res.status}`);
    payment = (await res.json()) as typeof payment;
  } catch {
    return NextResponse.json(
      { ok: false, error: "no se pudo consultar el pago" },
      { status: 500 },
    );
  }

  if (payment.status !== "approved" || payment.external_reference !== `pos:${saleId}`) {
    return NextResponse.json({ ok: true });
  }

  const amountCents = Math.round(Number(payment.transaction_amount ?? 0) * 100);
  if (amountCents !== sale.total_cents) {
    console.warn(
      `Pago QR ${paymentId} por ${amountCents} no coincide con la venta ${saleId} (${sale.total_cents}).`,
    );
    return NextResponse.json({ ok: true, ignored: "monto distinto" });
  }

  const { error } = await admin.rpc("confirm_pos_qr_payment", {
    p_sale_id: saleId,
    p_payment_id: paymentId,
    p_amount_cents: amountCents,
  });
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
