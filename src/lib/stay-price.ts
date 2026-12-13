/**
 * Precio de una estadía noche por noche, con fin de semana (D-199, E.130).
 *
 * Es la misma regla que `room_stay_price` en la base (0118), que es la que
 * cobra. Acá se usa solo para mostrar estimaciones antes de confirmar
 * (reserva web, mover en el Calendario); el monto final lo calcula la base.
 */

export type MixedStayRule = "per_night" | "all_weekday" | "all_weekend";

export const MIXED_STAY_RULES: Array<{ value: MixedStayRule; label: string }> = [
  { value: "per_night", label: "Cada noche con su precio" },
  { value: "all_weekday", label: "Toda la estadía a precio de semana" },
  { value: "all_weekend", label: "Toda la estadía a precio de fin de semana" },
];

/** Noches de fin de semana por defecto: viernes y sábado (día ISO en que empiezan). */
export const DEFAULT_WEEKEND_NIGHTS = [5, 6];

/** Nombres de la noche por día ISO (1 = lunes … 7 = domingo). */
export const NIGHT_LABELS: Record<number, string> = {
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
  7: "Domingo",
};

export type NightPrices = {
  weekdayNight: number;
  weekdayExtra: number;
  weekendNight: number;
  weekendExtra: number;
};

export type WeekendConfig = {
  weekendNights: readonly number[];
  rule: MixedStayRule;
};

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Día ISO (1 = lunes … 7 = domingo) de una fecha AAAA-MM-DD. */
export function isoWeekday(iso: string): number {
  const day = parseISO(iso).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Fechas de cada noche de la estadía (la noche empieza ese día). */
export function stayNights(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  const end = parseISO(checkOut).getTime();
  for (let t = parseISO(checkIn).getTime(); t < end; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Total de la estadía. `adults` null = sin persona extra (reservas del panel);
 * con valor, cada persona después de la primera paga la persona extra de esa
 * noche (0 = igual a la noche).
 */
export function stayPrice(
  prices: NightPrices,
  checkIn: string,
  checkOut: string,
  adults: number | null,
  config: WeekendConfig,
): { total: number; nights: number; weekendNights: number } {
  const nights = stayNights(checkIn, checkOut);
  const isWeekend = nights.map((d) => config.weekendNights.includes(isoWeekday(d)));
  const weekendCount = isWeekend.filter(Boolean).length;
  const mixed = weekendCount > 0 && weekendCount < nights.length;

  let total = 0;
  nights.forEach((_, i) => {
    let weekend = isWeekend[i];
    if (mixed && config.rule === "all_weekday") weekend = false;
    if (mixed && config.rule === "all_weekend") weekend = true;
    const night = weekend ? prices.weekendNight : prices.weekdayNight;
    const extra = weekend ? prices.weekendExtra : prices.weekdayExtra;
    total += night;
    if (adults !== null) total += (extra > 0 ? extra : night) * Math.max(0, adults - 1);
  });
  return { total, nights: nights.length, weekendNights: weekendCount };
}

export function asMixedStayRule(value: unknown): MixedStayRule {
  return value === "all_weekday" || value === "all_weekend" ? value : "per_night";
}
