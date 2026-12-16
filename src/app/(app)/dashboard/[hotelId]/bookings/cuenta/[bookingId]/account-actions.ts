"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { noticeChargeToGuest } from "@/lib/charge-notice";
import { formatMoney } from "@/lib/format";
import { parseAges } from "@/lib/occupancy";
import { isValidPaymentAmountCents, pesosToCents } from "@/lib/payment-registration";
import { registerPaymentForBooking } from "@/lib/register-payment";
import { createClient } from "@/lib/supabase/server";

const VOID_REASON_MIN = 3;
const VOID_REASON_MAX = 200;

function back(hotelId: string, bookingId: string, key: "ok" | "error", message: string): never {
  revalidatePath(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);
  redirect(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}?${key}=${encodeURIComponent(message)}`);
}

/**
 * Registra un pago desde la cuenta de la reserva (M12). El importe debe ser
 * mayor a 0 y no mayor al saldo pendiente (lo valida la base); el tipo lo
 * calcula la base (`deposit` sin check-in, `full` al cubrir el saldo,
 * `partial` en el resto).
 */
export async function registerAccountPayment(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  const amountCents = pesosToCents(String(formData.get("amountPesos") ?? "0"));
  const method = String(formData.get("method") ?? "cash");

  if (!bookingId || !isValidPaymentAmountCents(amountCents)) {
    back(hotelId, bookingId, "error", "Importe inválido.");
  }

  const result = await registerPaymentForBooking({
    hotelId,
    bookingId,
    amountCents,
    method,
  });
  if (!result.ok) back(hotelId, bookingId, "error", result.message);

  back(hotelId, bookingId, "ok", "Pago registrado.");
}

/**
 * Anula un pago desde la cuenta de la reserva (M13): movimiento compensatorio
 * con motivo obligatorio. La autoridad es la RPC `void_booking_payment`
 * (0142), que exige `payments.authorize`.
 */
export async function voidAccountPayment(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  const paymentId = String(formData.get("paymentId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!paymentId || reason.length < VOID_REASON_MIN) {
    back(hotelId, bookingId, "error", `Indicá el motivo de la anulación (mínimo ${VOID_REASON_MIN} caracteres).`);
  }
  if (reason.length > VOID_REASON_MAX) {
    back(hotelId, bookingId, "error", `El motivo no puede superar los ${VOID_REASON_MAX} caracteres.`);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_booking_payment", {
    p_payment_id: paymentId,
    p_reason: reason,
  });
  if (error) back(hotelId, bookingId, "error", error.message);

  back(hotelId, bookingId, "ok", "Pago anulado. El importe vuelve al saldo.");
}

/** Cargo por daño descubierto después del check-out (D-190): encargado, motivo e incidencia. */
export async function addPostCheckoutCharge(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  await requirePermission(hotelId, "charges", "authorize");

  const description = String(formData.get("description") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const ticketId = String(formData.get("ticketId") ?? "");
  const amountCents = Math.round(Number(formData.get("amountPesos") ?? "0") * 100);
  if (!bookingId || description.length < 2 || amountCents <= 0) {
    back(hotelId, bookingId, "error", "Completá concepto e importe del cargo.");
  }
  if (reason.length < 3) back(hotelId, bookingId, "error", "Indicá el motivo del cargo.");
  if (!ticketId) back(hotelId, bookingId, "error", "Elegí la incidencia que respalda el cargo.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_post_checkout_charge", {
    p_booking_id: bookingId,
    p_description: description,
    p_amount_cents: amountCents,
    p_reason: reason,
    p_ticket_id: ticketId,
  });
  if (error) back(hotelId, bookingId, "error", error.message);

  const notice = await noticeChargeToGuest(supabase, bookingId, description, amountCents);
  back(hotelId, bookingId, "ok", `Cargo posterior registrado. ${notice}`);
}

/**
 * Cambiar las personas de una reserva (Paquete 23). Con una sola habitación
 * recalcula el precio: si cambia, primero se muestra el nuevo total y se pide
 * confirmar. Los pagos no se tocan: el saldo sale del nuevo total.
 */
export async function changeBookingGuests(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  await requirePermission(hotelId, "bookings", "edit");

  const adults = Number(formData.get("adults") ?? "1");
  const ages = parseAges([String(formData.get("childAges") ?? "")]);
  const confirmed = String(formData.get("confirm") ?? "") === "1";
  if (!Number.isInteger(adults) || adults < 1 || adults > 20) {
    back(hotelId, bookingId, "error", "Revisá la cantidad de adultos (1 a 20).");
  }
  if (ages === null) back(hotelId, bookingId, "error", "La edad de cada menor va de 0 a 17 años, separadas por coma.");

  const supabase = await createClient();
  if (!confirmed) {
    const { data, error } = await supabase.rpc("booking_guests_quote", {
      p_booking_id: bookingId,
      p_adults: adults,
      p_children_ages: ages.length > 0 ? ages : null,
    });
    if (error) back(hotelId, bookingId, "error", error.message);
    const q = ((data ?? []) as Array<{ old_total_cents: number; new_total_cents: number | null; repriced: boolean }>)[0];
    if (q?.repriced && q.new_total_cents === null) {
      back(hotelId, bookingId, "error", "La tarifa de esta habitación no tiene precio para esa cantidad de personas.");
    }
    if (q?.repriced && q.new_total_cents !== q.old_total_cents) {
      const params = new URLSearchParams({
        personas: String(adults),
        edades: ages.join(","),
        antes: String(q.old_total_cents),
        nuevo: String(q.new_total_cents),
      });
      redirect(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}?${params.toString()}#personas`);
    }
  }

  const { data, error } = await supabase.rpc("set_booking_guests", {
    p_booking_id: bookingId,
    p_adults: adults,
    p_children_ages: ages.length > 0 ? ages : null,
    p_accept_price_change: true,
  });
  if (error) back(hotelId, bookingId, "error", error.message);
  const result = ((data ?? []) as Array<{ old_total_cents: number; new_total_cents: number }>)[0];
  back(
    hotelId,
    bookingId,
    "ok",
    result && result.new_total_cents !== result.old_total_cents
      ? `Personas actualizadas. Nuevo total: ${formatMoney(result.new_total_cents)}. Los pagos no cambian.`
      : "Personas actualizadas.",
  );
}
