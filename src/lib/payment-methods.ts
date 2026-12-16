/**
 * Métodos de pago del panel. Lista única compartida por Recepción,
 * «Nueva reserva» y la cuenta de la reserva (M12). Debe coincidir con el
 * CHECK de `payments.method` (migración 0027).
 */
export const PAYMENT_METHODS = [
  { value: "cash", label: "Efectivo" },
  { value: "debit", label: "Débito" },
  { value: "credit", label: "Crédito" },
  { value: "transfer", label: "Transferencia" },
  { value: "qr", label: "QR" },
  { value: "other", label: "Otro" },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

const LABELS = new Map<string, string>(PAYMENT_METHODS.map((m) => [m.value, m.label]));

export function paymentMethodLabel(value: string): string {
  return LABELS.get(value) ?? value;
}

export function isPaymentMethod(value: string): value is PaymentMethod {
  return LABELS.has(value);
}
