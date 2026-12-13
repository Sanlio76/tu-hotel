/**
 * Tramos (líneas) de una reserva. Después de un traslado por tramos (D-188)
 * una reserva tiene una línea por habitación y período: para mostrar «dónde
 * está hoy» se usan las líneas vigentes.
 */

export type StayLine = {
  check_in?: string | null;
  check_out?: string | null;
  status?: string | null;
};

/**
 * Líneas vigentes en `today` (check_in ≤ hoy < check_out). Si ninguna cubre hoy
 * (llega más adelante, o sale hoy), las del primer tramo futuro o, si no hay,
 * las del último tramo. Ignora las canceladas. Sin fechas, devuelve todas.
 */
export function currentLines<T extends StayLine>(lines: readonly T[], today: string): T[] {
  const active = lines.filter((l) => l.status !== "cancelled");
  if (active.some((l) => !l.check_in || !l.check_out)) return active;
  const covering = active.filter((l) => l.check_in! <= today && today < l.check_out!);
  if (covering.length > 0) return covering;
  const future = active.filter((l) => l.check_in! > today);
  if (future.length > 0) {
    const first = future.reduce((min, l) => (l.check_in! < min ? l.check_in! : min), future[0].check_in!);
    return future.filter((l) => l.check_in === first);
  }
  if (active.length === 0) return active;
  const last = active.reduce((max, l) => (l.check_out! > max ? l.check_out! : max), active[0].check_out!);
  return active.filter((l) => l.check_out === last);
}
