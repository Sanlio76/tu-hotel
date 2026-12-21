/**
 * Límites de un rango de días según la zona horaria del hotel: instantes UTC
 * de la medianoche local del primer día y del día siguiente al último.
 * Espeja el corte por día del hotel que usan `hotelToday` (TS) y
 * `cash_close_report`/`revenue_report` (SQL), para no acotar por UTC.
 */

function offsetMs(tz: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** Instante UTC de la medianoche local de `isoDate` (YYYY-MM-DD) en `tz`. */
function localMidnightUtc(tz: string, isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  try {
    // Dos pasadas: la segunda corrige si el offset cambió entre la medianoche
    // UTC inicial y la medianoche local (transiciones de horario).
    let candidate = guess - offsetMs(tz, new Date(guess));
    candidate = guess - offsetMs(tz, new Date(candidate));
    return new Date(candidate);
  } catch {
    return new Date(guess);
  }
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function hotelDayBounds(
  timezone: string | null | undefined,
  fromDate: string,
  toDate: string,
): { from: Date; toExclusive: Date } {
  const tz = timezone?.trim() ? timezone.trim() : "UTC";
  return {
    from: localMidnightUtc(tz, fromDate),
    toExclusive: localMidnightUtc(tz, addDaysIso(toDate, 1)),
  };
}
