/**
 * Tarifas por cantidad de personas y menores por edad (Paquete 23, 0127).
 *
 * Misma regla que `room_stay_quote_people` en la base, que es la que cobra.
 * Acá se valida lo que se carga en pantalla y se arman estimaciones y textos.
 */

export type PricingMode = "extra_person" | "by_occupancy";

export const PRICING_MODES: Array<{ value: PricingMode; label: string }> = [
  { value: "extra_person", label: "Precio por noche + persona extra" },
  { value: "by_occupancy", label: "Precio según cantidad de personas" },
];

export function asPricingMode(value: unknown): PricingMode {
  return value === "by_occupancy" ? "by_occupancy" : "extra_person";
}

export type OccupancyTier = {
  min_guests: number;
  max_guests: number;
  night_cents: number;
  weekend_night_cents: number | null;
};

export type ChildCharge = "free" | "fixed" | "as_adult";

export const CHILD_CHARGES: Array<{ value: ChildCharge; label: string }> = [
  { value: "free", label: "Gratis" },
  { value: "fixed", label: "Monto fijo por noche" },
  { value: "as_adult", label: "Cuenta como adulto" },
];

export type ChildAgeBand = {
  min_age: number;
  max_age: number;
  charge: ChildCharge;
  night_cents: number | null;
};

export const MAX_GUESTS = 20;
export const MAX_CHILD_AGE = 17;

/** Tramos de personas: desde 1, sin huecos ni superposiciones. null = válidos. */
export function validateTiers(tiers: OccupancyTier[]): string | null {
  if (tiers.length === 0) return "Cargá al menos un tramo de personas.";
  const sorted = [...tiers].sort((a, b) => a.min_guests - b.min_guests);
  let prev = 0;
  for (const t of sorted) {
    if (
      !Number.isInteger(t.min_guests) ||
      !Number.isInteger(t.max_guests) ||
      t.min_guests < 1 ||
      t.max_guests > MAX_GUESTS ||
      t.max_guests < t.min_guests
    ) {
      return `Cada tramo va de 1 a ${MAX_GUESTS} personas, con el «hasta» mayor o igual al «desde».`;
    }
    if (!Number.isInteger(t.night_cents) || t.night_cents < 0) return "Revisá los precios: no pueden quedar vacíos ni ser negativos.";
    if (t.weekend_night_cents !== null && (!Number.isInteger(t.weekend_night_cents) || t.weekend_night_cents < 0)) {
      return "Revisá los precios de fin de semana.";
    }
    if (t.min_guests <= prev) return `Los tramos se superponen en ${t.min_guests} ${t.min_guests === 1 ? "persona" : "personas"}.`;
    if (t.min_guests > prev + 1) return `Falta un tramo para ${prev + 1} ${prev + 1 === 1 ? "persona" : "personas"}.`;
    prev = t.max_guests;
  }
  return null;
}

/** Tramos de edad: vacíos, o de 0 a 17 años sin huecos ni superposiciones. */
export function validateChildBands(bands: ChildAgeBand[]): string | null {
  if (bands.length === 0) return null;
  const sorted = [...bands].sort((a, b) => a.min_age - b.min_age);
  let prev = -1;
  for (const b of sorted) {
    if (
      !Number.isInteger(b.min_age) ||
      !Number.isInteger(b.max_age) ||
      b.min_age < 0 ||
      b.max_age > MAX_CHILD_AGE ||
      b.max_age < b.min_age
    ) {
      return `Cada tramo de edad va de 0 a ${MAX_CHILD_AGE} años, con el «hasta» mayor o igual al «desde».`;
    }
    if (b.charge === "fixed" && (b.night_cents === null || !Number.isInteger(b.night_cents) || b.night_cents < 0)) {
      return `Poné el monto por noche del tramo de ${b.min_age} a ${b.max_age} años.`;
    }
    if (b.min_age <= prev) return `Los tramos de edad se superponen en ${b.min_age} años.`;
    if (b.min_age > prev + 1) return `Falta un tramo para menores de ${prev + 1} años.`;
    prev = b.max_age;
  }
  if (prev < MAX_CHILD_AGE) return `Falta un tramo para menores de ${prev + 1} años.`;
  return null;
}

/**
 * Efecto de los menores en el precio: cuántos cuentan como adulto y cuánto
 * suman por noche. Sin tramos, no cambian nada. Una edad sin tramo da error.
 */
export function childEffects(
  bands: ChildAgeBand[],
  ages: readonly number[],
): { asAdult: number; fixedCents: number } | { error: string } {
  if (bands.length === 0 || ages.length === 0) return { asAdult: 0, fixedCents: 0 };
  let asAdult = 0;
  let fixedCents = 0;
  for (const age of ages) {
    const band = bands.find((b) => age >= b.min_age && age <= b.max_age);
    if (!band) return { error: `No hay precio cargado para menores de ${age} años.` };
    if (band.charge === "as_adult") asAdult += 1;
    else if (band.charge === "fixed") fixedCents += band.night_cents ?? 0;
  }
  return { asAdult, fixedCents };
}

export function tierFor(tiers: readonly OccupancyTier[], guests: number): OccupancyTier | null {
  return tiers.find((t) => guests >= t.min_guests && guests <= t.max_guests) ?? null;
}

function pesos(cents: number): string {
  return `$${(cents / 100).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
}

function guestsLabel(t: OccupancyTier): string {
  return t.min_guests === t.max_guests ? `${t.min_guests}` : `${t.min_guests}-${t.max_guests}`;
}

/** Resumen legible: «1-2 pers. $500 · 3 $650 · 4 $750». */
export function tiersSummary(tiers: readonly OccupancyTier[], weekend = false): string {
  const sorted = [...tiers].sort((a, b) => a.min_guests - b.min_guests);
  return sorted
    .map((t, i) => {
      const cents = weekend ? (t.weekend_night_cents ?? t.night_cents) : t.night_cents;
      return `${guestsLabel(t)}${i === 0 ? " pers." : ""} ${pesos(cents)}`;
    })
    .join(" · ");
}

export function childBandsSummary(bands: readonly ChildAgeBand[]): string {
  return [...bands]
    .sort((a, b) => a.min_age - b.min_age)
    .map((b) => {
      const ages = b.min_age === b.max_age ? `${b.min_age} años` : `${b.min_age} a ${b.max_age} años`;
      const how =
        b.charge === "free" ? "gratis" : b.charge === "as_adult" ? "como adulto" : `${pesos(b.night_cents ?? 0)} por noche`;
      return `${ages}: ${how}`;
    })
    .join(" · ");
}

/** Máximo de personas con precio en una tarifa por tramos. */
export function maxTierGuests(tiers: readonly OccupancyTier[]): number {
  return tiers.reduce((max, t) => Math.max(max, t.max_guests), 0);
}

/** Edades de menores de un formulario («5,14» o varios campos). */
export function parseAges(values: readonly string[]): number[] | null {
  const ages: number[] = [];
  for (const raw of values.flatMap((v) => v.split(","))) {
    const text = raw.trim();
    if (!text) continue;
    const age = Number(text);
    if (!Number.isInteger(age) || age < 0 || age > MAX_CHILD_AGE) return null;
    ages.push(age);
  }
  return ages;
}
