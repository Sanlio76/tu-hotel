import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { isPaymentMethod } from "@/lib/payment-methods";
import {
  isPaymentType,
  isValidPaymentAmountCents,
  type PaymentType,
} from "@/lib/payment-registration";
import { createClient } from "@/lib/supabase/server";

export type RegisterPaymentResult =
  | { ok: true; balanceCents: number }
  | { ok: false; message: string };

/**
 * Registra un pago de una reserva (M12). La autoridad es la RPC
 * `register_booking_payment` (0141): valida permiso `payments.create`,
 * importe mayor a 0 y no mayor al saldo pendiente, e inserta con actor y
 * fecha. Acá se hace el chequeo de servidor (permiso + forma del input) y se
 * resuelve el tipo cuando no viene explícito (cuenta de la reserva).
 */
export async function registerPaymentForBooking(input: {
  hotelId: string;
  bookingId: string;
  amountCents: number;
  method: string;
  type: PaymentType | null;
}): Promise<RegisterPaymentResult> {
  try {
    await requirePermission(input.hotelId, "payments", "create");
  } catch (error) {
    return {
      ok: false,
      message: isAppError(error) ? error.message : "Sin permiso para registrar pagos.",
    };
  }

  if (!isValidPaymentAmountCents(input.amountCents)) {
    return { ok: false, message: "El importe debe ser mayor a 0." };
  }
  if (!isPaymentMethod(input.method)) {
    return { ok: false, message: "Método de pago inválido." };
  }
  if (input.type !== null && !isPaymentType(input.type)) {
    return { ok: false, message: "Tipo de pago inválido." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_booking_payment", {
    p_booking_id: input.bookingId,
    p_amount_cents: input.amountCents,
    p_method: input.method,
    p_type: input.type ?? null,
  });
  if (error) return { ok: false, message: error.message };

  return { ok: true, balanceCents: (data as number) ?? 0 };
}
