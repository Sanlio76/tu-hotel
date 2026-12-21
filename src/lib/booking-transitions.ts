import { registerPaymentForBooking } from "@/lib/register-payment";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Núcleo compartido de check-in/check-out: lo usan Recepción (escritorio y
 * móvil), Reservas y el panel de Calendario, para que las validaciones y los
 * datos guardados no dependan de la pantalla.
 *
 * Check-in con seña (M12/M15): si el formulario trae importe, primero se
 * registra el pago por la RPC `register_booking_payment` (con la reserva
 * todavía confirmada, para que el tipo salga `deposit` —o `full` si cubre el
 * saldo—) y recién después el check-in. Sin importe, directo al check-in.
 */
export async function attemptCheckIn(
  formData: FormData,
): Promise<{ issuedPin?: string } | { error: string }> {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) return { error: "Reserva inválida." };

  const rawAmount = Number(formData.get("amountPesos") ?? "0");
  const amountCents = Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) : 0;
  const method = String(formData.get("method") ?? "cash");

  let depositRegistered = false;
  if (amountCents > 0) {
    const pay = await registerPaymentForBooking({ hotelId, bookingId, amountCents, method });
    if (!pay.ok) return { error: pay.message };
    depositRegistered = true;
  }

  const supabase = await createClient();
  const { data: issuedPin, error: ciError } = await supabase.rpc("check_in_booking", {
    p_booking_id: bookingId,
  });
  if (ciError) {
    return {
      error: depositRegistered
        ? `La seña quedó registrada. Reintentá el check-in sin volver a cargarla. (${ciError.message})`
        : ciError.message,
    };
  }
  return { issuedPin: typeof issuedPin === "string" && issuedPin ? issuedPin : undefined };
}

export type CheckoutResult = { ok: true } | { ok: false; error: string };

/**
 * Check-out común: saldo/motivo y comprobante en la RPC `check_out_booking`
 * extendida (0152; comprobante atómico opcional). Antes de aplicar la 0152
 * (firma de 2 args), si PostgREST no encuentra el parámetro nuevo se cae a
 * la llamada anterior + update acotado del comprobante con error chequeado:
 * el código funciona tanto si se despliega antes como después de migrar
 * (el orden recomendado sigue siendo migrar primero).
 */
export async function performCheckOut(input: {
  hotelId: string;
  bookingId: string;
  balanceReason: string;
  invoiceNumber: string;
}): Promise<CheckoutResult> {
  const { hotelId, bookingId } = input;
  const balanceReason = input.balanceReason.trim() || null;
  const invoiceNumber = input.invoiceNumber.trim().slice(0, 40) || null;

  const supabase = await createClient();
  const { error } = await supabase.rpc("check_out_booking", {
    p_booking_id: bookingId,
    p_balance_reason: balanceReason,
    p_invoice_number: invoiceNumber,
  });
  if (!error) return { ok: true };

  const code = (error as { code?: string }).code;
  const signatureMissing =
    code === "PGRST202" || error.message.includes("p_invoice_number");
  if (!signatureMissing) return { ok: false, error: error.message };

  // Fallback pre-0152: firma anterior (uuid, text) + comprobante aparte.
  const { error: legacyError } = await supabase.rpc("check_out_booking", {
    p_booking_id: bookingId,
    p_balance_reason: balanceReason,
  });
  if (legacyError) return { ok: false, error: legacyError.message };

  if (invoiceNumber) {
    const admin = createAdminClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error: updateError } = await admin
      .from("bookings")
      .update({ invoice_number: invoiceNumber })
      .eq("id", bookingId)
      .eq("hotel_id", hotelId);
    if (updateError) {
      return {
        ok: false,
        error: `El check-out quedó registrado, pero el comprobante no se guardó (${updateError.message}).`,
      };
    }
    await admin.from("audit_log").insert({
      hotel_id: hotelId,
      actor_user_id: user?.id ?? null,
      action: "booking.invoice_number",
      entity: "booking",
      entity_id: bookingId,
      detail: { invoice_number: invoiceNumber },
    });
  }
  return { ok: true };
}
