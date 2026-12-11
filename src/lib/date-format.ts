/**
 * Fechas legibles en español rioplatense para la interfaz.
 * Nunca mostrar ISO (2028-01-05) al usuario.
 */

function parseISODate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

const DAY_MONTH = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const DAY_MONTH_YEAR = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function parts(d: Date, withYear: boolean): string {
  const fmt = withYear ? DAY_MONTH_YEAR : DAY_MONTH;
  const map = Object.fromEntries(
    fmt.formatToParts(d).map((p) => [p.type, p.value]),
  );
  return withYear
    ? `${map.day} ${map.month} ${map.year}`
    : `${map.day} ${map.month}`;
}

/** "5 ene 2028" (con año) o el valor tal cual si no parsea. */
export function formatDateEsAr(iso: string): string {
  const d = parseISODate(iso);
  return d ? parts(d, true) : iso;
}

/** Rango legible: "5 ene → 6 ene 2028 · 1 noche" (el año va al final). */
export function formatStayRange(checkIn: string, checkOut: string): string {
  const a = parseISODate(checkIn);
  const b = parseISODate(checkOut);
  if (!a || !b) return `${checkIn} → ${checkOut}`;
  const nights = Math.max(
    0,
    Math.round((b.getTime() - a.getTime()) / 86_400_000),
  );
  const start =
    a.getUTCFullYear() === b.getUTCFullYear() ? parts(a, false) : parts(a, true);
  return `${start} → ${parts(b, true)} · ${nights} ${nights === 1 ? "noche" : "noches"}`;
}
