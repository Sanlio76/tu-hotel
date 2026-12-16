/**
 * Etiquetas de los tipos de pago (`payments.type`). Incluye `reversal`
 * (M13), que se muestra como «Anulación». Fuente: enum de la columna (0027
 * + 0142).
 */
export const PAYMENT_TYPES = ["deposit", "partial", "full", "reversal"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

const LABELS: Record<PaymentType, string> = {
  deposit: "Seña",
  partial: "Parcial",
  full: "Total",
  reversal: "Anulación",
};

export function paymentTypeLabel(value: string): string {
  return (LABELS as Record<string, string>)[value] ?? value;
}

export function isPaymentType(value: string): value is PaymentType {
  return (PAYMENT_TYPES as readonly string[]).includes(value);
}
