/**
 * Cuenta del huésped: cálculo centralizado del saldo de una reserva.
 * Espejo de `public.booking_balance` en SQL:
 * saldo = alojamiento + consumos vigentes − pagos.
 */

export type ChargeLike = { amount_cents: number; voided_at?: string | null };
export type PaymentLike = { amount_cents: number };

export function sumCents(rows: Array<{ amount_cents: number }>): number {
  return rows.reduce((sum, r) => sum + r.amount_cents, 0);
}

/** Suma solo consumos no anulados. */
export function chargesTotalCents(charges: ChargeLike[]): number {
  return charges
    .filter((c) => !c.voided_at)
    .reduce((sum, c) => sum + c.amount_cents, 0);
}

export function bookingBalanceCents(input: {
  totalCents: number;
  chargesCents: number;
  paymentsCents: number;
}): number {
  return input.totalCents + input.chargesCents - input.paymentsCents;
}

/** Resumen completo de la cuenta desde las filas ya cargadas. */
export function accountSummary(booking: {
  total_cents: number;
  payments: PaymentLike[];
  booking_charges: ChargeLike[];
}): {
  accommodationCents: number;
  chargesCents: number;
  paymentsCents: number;
  balanceCents: number;
} {
  const chargesCents = chargesTotalCents(booking.booking_charges);
  const paymentsCents = sumCents(booking.payments);
  return {
    accommodationCents: booking.total_cents,
    chargesCents,
    paymentsCents,
    balanceCents: bookingBalanceCents({
      totalCents: booking.total_cents,
      chargesCents,
      paymentsCents,
    }),
  };
}
