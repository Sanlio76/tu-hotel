/**
 * Registro de pagos (M12): validaciones puras del importe y del modo de la
 * pantalla. El tipo del pago (deposit/full/partial) lo calcula la base en
 * `register_booking_payment` (0141); acá no se decide.
 */

/** Convierte un importe en pesos (string del formulario) a centavos enteros. */
export function pesosToCents(pesos: number | string): number {
  const n = Number(pesos);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

/** Importe de pago válido: entero y mayor que 0. */
export function isValidPaymentAmountCents(cents: number): boolean {
  return Number.isInteger(cents) && cents > 0;
}

/** Modo elegido en «Nueva reserva» (etiqueta de pantalla, no el tipo de pago). */
export const PAYMENT_MODES = ["none", "deposit", "full"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export function isPaymentMode(value: string): value is PaymentMode {
  return (PAYMENT_MODES as readonly string[]).includes(value);
}

/**
 * Seña sugerida al hacer check-in (definición de operación hotelera): un
 * porcentaje configurable del total de la reserva. Devuelve null si no hay
 * porcentaje válido o el total no da un importe positivo. Recepción puede
 * cambiar el monto precargado o dejarlo en 0.
 */
export function suggestedCheckinDepositCents(
  totalCents: number,
  percent: number | null | undefined,
): number | null {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return null;
  if (percent <= 0 || percent > 100 || totalCents <= 0) return null;
  const suggested = Math.round((totalCents * percent) / 100);
  return suggested > 0 ? suggested : null;
}
