/**
 * Precio de una estadía noche por noche, con fin de semana (D-199, E.130).
 *
 * Es la misma regla que `room_stay_price` en la base (0118), que es la que
 * cobra. Acá se usa solo para mostrar estimaciones antes de confirmar
 * (reserva web, mover en el Calendario); el monto final lo calcula la base.
 * Desde el Paquete 23 suma tarifas por cantidad de personas y menores por edad.
 */

import { tierFor, type OccupancyTier } from "@/lib/occupancy";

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
  /** Tramos por cantidad de personas (tarifa `by_occupancy`); sin tramos, persona extra. */
  occupancy?: readonly OccupancyTier[] | null;
};

/** Efecto de los menores (`childEffects`): cuentan como adulto o suman por noche. */
export type ChildPricing = { asAdult: number; fixedCents: number };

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
 * Total de la estadía. `adults` null = sin personas (listado, varias
 * habitaciones): solo la noche o el primer tramo. Con valor:
 * - persona extra: cada persona después de la primera paga la persona extra
 *   de esa noche (0 = igual a la noche);
 * - por cantidad de personas: el tramo de esa cantidad; sin tramo,
 *   `missingTier` y total 0 (la base no lo cobra).
 * Los menores que cuentan como adulto suman personas; los de monto fijo suman
 * por noche.
 */
/** Extras de la tarifa (0137): por estadía una vez + por noche por cada noche. */
export type StayExtras = { perStayCents?: number; perNightCents?: number };

/** Una noche del detalle (M7): fecha, tipo de noche, personas/tramo usados y su importe. */
export type StayNightLine = {
  date: string;
  weekend: boolean;
  guests: number | null;
  tierLabel: string | null;
  /** Precio de la noche (o del tramo) de esa noche, sin personas extra ni menores fijos. */
  nightCents: number;
  /** Persona extra + menores de monto fijo de esa noche. */
  peopleCents: number;
  totalCents: number;
};

export function stayPrice(
  prices: NightPrices,
  checkIn: string,
  checkOut: string,
  adults: number | null,
  config: WeekendConfig,
  children: ChildPricing = { asAdult: 0, fixedCents: 0 },
  extras: StayExtras = {},
): { total: number; nights: number; weekendNights: number; missingTier: boolean; lines: StayNightLine[] } {
  const nights = stayNights(checkIn, checkOut);
  const guests = adults === null ? null : adults + children.asAdult;
  const childFixed = adults === null ? 0 : children.fixedCents;
  const tiers = prices.occupancy && prices.occupancy.length > 0
    ? [...prices.occupancy].sort((a, b) => a.min_guests - b.min_guests)
    : null;
  const tier = tiers ? (guests === null ? tiers[0] : tierFor(tiers, guests)) : null;
  if (tiers && !tier) {
    return { total: 0, nights: nights.length, weekendNights: 0, missingTier: true, lines: [] };
  }
  const tierLabel = tier
    ? tier.min_guests === tier.max_guests
      ? `${tier.min_guests} pers.`
      : `${tier.min_guests}-${tier.max_guests} pers.`
    : null;
  const isWeekend = nights.map((d) => config.weekendNights.includes(isoWeekday(d)));
  const weekendCount = isWeekend.filter(Boolean).length;
  const mixed = weekendCount > 0 && weekendCount < nights.length;

  let total = 0;
  const lines: StayNightLine[] = [];
  nights.forEach((date, i) => {
    let weekend = isWeekend[i];
    if (mixed && config.rule === "all_weekday") weekend = false;
    if (mixed && config.rule === "all_weekend") weekend = true;
    let nightCents: number;
    let peopleCents: number;
    if (tier) {
      nightCents = weekend ? (tier.weekend_night_cents ?? tier.night_cents) : tier.night_cents;
      peopleCents = childFixed;
    } else {
      nightCents = weekend ? prices.weekendNight : prices.weekdayNight;
      const extra = weekend ? prices.weekendExtra : prices.weekdayExtra;
      peopleCents =
        guests === null ? 0 : (extra > 0 ? extra : nightCents) * Math.max(0, guests - 1) + childFixed;
    }
    total += nightCents + peopleCents;
    lines.push({
      date,
      weekend,
      guests,
      tierLabel,
      nightCents,
      peopleCents,
      totalCents: nightCents + peopleCents,
    });
  });
  // Extras como renglones aparte de la tarifa (0137): por estadía una vez y
  // por noche por cada noche, sin importar personas. Sin tramo no hay precio
  // (el retorno anticipado de arriba ya cortó con total 0). No van en las
  // líneas nocturnas: se muestran como renglones propios (M7).
  total += (extras.perStayCents ?? 0) + (extras.perNightCents ?? 0) * nights.length;
  return { total, nights: nights.length, weekendNights: weekendCount, missingTier: false, lines };
}

/**
 * Precio sin promo de una cotización de la base (0137): `normal_cents` solo
 * trae lo nocturno (la promo no descuenta extras), así que el precio tachado
 * correcto es normal + los extras de la tarifa.
 */
export type QuoteAmounts = {
  totalCents: number;
  normalCents: number | null;
  extrasPerStayCents?: number | null;
  extrasPerNightCents?: number | null;
};

export function withoutPromoCents(quote: QuoteAmounts): number | null {
  if (quote.normalCents === null) return null;
  return quote.normalCents + (quote.extrasPerStayCents ?? 0) + (quote.extrasPerNightCents ?? 0);
}

/** Ahorro de la promo respecto del precio sin promo (con extras incluidos en ambos lados). */
export function promoSavingsCents(quote: QuoteAmounts): number {
  const without = withoutPromoCents(quote);
  return without === null ? 0 : Math.max(0, without - quote.totalCents);
}

export function asMixedStayRule(value: unknown): MixedStayRule {
  return value === "all_weekday" || value === "all_weekend" ? value : "per_night";
}
