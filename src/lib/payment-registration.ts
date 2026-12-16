/**
 * Registro de pagos (M12): validaciones puras y resolución del tipo de pago.
 * El espejo en la base es la RPC `register_booking_payment` (0141), que es la
 * autoridad; acá vive la lógica compartida y unit-testable.
 */

/** Tipos de pago admitidos por `payments.type` (0027). */
export const PAYMENT_TYPES = ["deposit", "partial", "full"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export function isPaymentType(value: string): value is PaymentType {
  return (PAYMENT_TYPES as readonly string[]).includes(value);
}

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

export const PAYMENT_MODES = ["none", "deposit", "full"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export function isPaymentMode(value: string): value is PaymentMode {
  return (PAYMENT_MODES as readonly string[]).includes(value);
}

/**
 * Tipo explícito que manda «Nueva reserva» según el modo elegido. Para «seña»
 * es `deposit`; para «total» y «ninguno» se deja null y la base lo infiere
 * (cubre el saldo → `full`, si no → `partial`; M12).
 */
export function paymentTypeForMode(mode: PaymentMode): PaymentType | null {
  return mode === "deposit" ? "deposit" : null;
}
