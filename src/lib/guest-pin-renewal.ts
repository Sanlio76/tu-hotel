/** Textos y formato del tope de renovaciones del PIN de cargo (M15, 0148). */

export const GUEST_PIN_RENEWAL_LIMIT = 5;

export const GUEST_PIN_RENEWAL_LIMIT_TEXT = {
  es: "Llegaste al límite de renovaciones. Pedí un código nuevo en recepción.",
  en: "You've reached the renewal limit. Ask reception for a new code.",
} as const;

function partsInTz(iso: string, timeZone: string): Record<string, string> | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("es-AR", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date)) {
    parts[p.type] = p.value;
  }
  return parts;
}

/** Badge del panel: «Código renovado por el huésped · 22:14 · 2 de 5». */
export function formatGuestPinRenewalBadge(
  count: number | null | undefined,
  lastRenewedAt: string | null | undefined,
  timeZone: string,
): string | null {
  if (!count || count < 1 || !lastRenewedAt) return null;
  const p = partsInTz(lastRenewedAt, timeZone);
  if (!p) return null;
  return `Código renovado por el huésped · ${p.hour}:${p.minute} · ${count} de ${GUEST_PIN_RENEWAL_LIMIT}`;
}

/**
 * «Última renovación: 22:14» (Mi Estadía). Si fue otro día en la zona del
 * hotel, suma la fecha corta («· 12 dic»). `now` es inyectable para tests.
 */
export function formatGuestPinLastRenewal(
  lastRenewedAt: string | null | undefined,
  timeZone: string,
  lang: "es" | "en" = "es",
  now: Date = new Date(),
): string | null {
  if (!lastRenewedAt) return null;
  const p = partsInTz(lastRenewedAt, timeZone);
  if (!p) return null;
  const label = lang === "en" ? "Last renewal" : "Última renovación";
  const time = `${p.hour}:${p.minute}`;
  const nowParts = partsInTz(now.toISOString(), timeZone);
  const dayKey = (x: Record<string, string>) => `${x.year}-${x.month}-${x.day}`;
  if (!nowParts || dayKey(nowParts) === dayKey(p)) {
    return `${label}: ${time}`;
  }
  const month = new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
    timeZone,
    day: "numeric",
    month: "short",
  })
    .format(new Date(lastRenewedAt))
    .replace(/\./g, "")
    .replace(",", " ·");
  return `${label}: ${time} · ${month}`;
}
