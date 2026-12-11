/** Centinelas que devuelven las RPC de cargos cuando el PIN no valida (0072). */
export const CHARGE_PIN_WRONG_SENTINEL = "00000000-0000-4000-8000-000000000001";
export const CHARGE_PIN_LOCKED_SENTINEL = "00000000-0000-4000-8000-000000000002";

export const CHARGE_PIN_WRONG_MESSAGE =
  "El código de cargo no coincide con la habitación";
export const CHARGE_PIN_LOCKED_MESSAGE =
  "El código de cargo está bloqueado: pedile a Recepción que emita uno nuevo";

/** Mensaje para un resultado de cargo (venta/cargo manual) o null si fue aceptado. */
export function chargePinFailureMessage(resultId: unknown): string | null {
  if (resultId === CHARGE_PIN_WRONG_SENTINEL) return CHARGE_PIN_WRONG_MESSAGE;
  if (resultId === CHARGE_PIN_LOCKED_SENTINEL) return CHARGE_PIN_LOCKED_MESSAGE;
  return null;
}
