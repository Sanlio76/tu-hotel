import { describe, expect, it } from "vitest";

import {
  childBandsSummary,
  childEffects,
  parseAges,
  tiersSummary,
  validateChildBands,
  validateTiers,
  type ChildAgeBand,
  type OccupancyTier,
} from "@/lib/occupancy";
import { stayPrice, type NightPrices } from "@/lib/stay-price";

/** Tarifas por cantidad de personas y menores por edad (Paquete 23). 2099-01-05 es lunes. */

const TIERS: OccupancyTier[] = [
  { min_guests: 1, max_guests: 2, night_cents: 50000, weekend_night_cents: 60000 },
  { min_guests: 3, max_guests: 3, night_cents: 65000, weekend_night_cents: null },
  { min_guests: 4, max_guests: 4, night_cents: 75000, weekend_night_cents: 90000 },
];
const BY_OCCUPANCY: NightPrices = {
  weekdayNight: 50000,
  weekdayExtra: 0,
  weekendNight: 60000,
  weekendExtra: 0,
  occupancy: TIERS,
};
const EXTRA: NightPrices = { weekdayNight: 10000, weekdayExtra: 3000, weekendNight: 10000, weekendExtra: 3000 };
const FRI_SAT = { weekendNights: [5, 6], rule: "per_night" as const };
const BANDS: ChildAgeBand[] = [
  { min_age: 0, max_age: 2, charge: "free", night_cents: null },
  { min_age: 3, max_age: 11, charge: "fixed", night_cents: 10000 },
  { min_age: 12, max_age: 17, charge: "as_adult", night_cents: null },
];

describe("validateTiers", () => {
  it("acepta tramos desde 1 sin huecos y rechaza huecos, superposiciones y vacío", () => {
    expect(validateTiers(TIERS)).toBeNull();
    expect(validateTiers([])).toMatch(/al menos un tramo/);
    expect(validateTiers([TIERS[0], TIERS[2]])).toBe("Falta un tramo para 3 personas.");
    expect(validateTiers([TIERS[0], { ...TIERS[1], min_guests: 2 }])).toBe("Los tramos se superponen en 2 personas.");
    expect(validateTiers([{ ...TIERS[0], min_guests: 2 }])).toBe("Falta un tramo para 1 persona.");
  });
});

describe("stayPrice por cantidad de personas", () => {
  it("cobra el tramo de cada cantidad, entre semana y fin de semana", () => {
    const week = (adults: number | null) => stayPrice(BY_OCCUPANCY, "2099-01-05", "2099-01-06", adults, FRI_SAT);
    expect(week(1).total).toBe(50000);
    expect(week(2).total).toBe(50000);
    expect(week(3).total).toBe(65000);
    expect(week(4).total).toBe(75000);
    expect(week(null).total).toBe(50000);
    expect(week(5)).toMatchObject({ total: 0, missingTier: true });
    // Jueves a domingo: jueves de semana, viernes y sábado de fin de semana.
    expect(stayPrice(BY_OCCUPANCY, "2099-01-08", "2099-01-11", 3, FRI_SAT).total).toBe(3 * 65000);
    expect(stayPrice(BY_OCCUPANCY, "2099-01-08", "2099-01-11", 4, FRI_SAT).total).toBe(75000 + 2 * 90000);
  });

  it("la persona extra sigue igual que antes", () => {
    expect(stayPrice(EXTRA, "2099-01-05", "2099-01-07", 3, FRI_SAT).total).toBe(2 * (10000 + 2 * 3000));
    expect(stayPrice(EXTRA, "2099-01-05", "2099-01-07", null, FRI_SAT).total).toBe(20000);
  });
});

describe("menores por edad", () => {
  it("valida que los tramos cubran de 0 a 17 años", () => {
    expect(validateChildBands([])).toBeNull();
    expect(validateChildBands(BANDS)).toBeNull();
    expect(validateChildBands([BANDS[0], BANDS[2]])).toBe("Falta un tramo para menores de 3 años.");
    expect(validateChildBands([BANDS[0], BANDS[1]])).toBe("Falta un tramo para menores de 12 años.");
    expect(validateChildBands([BANDS[0], { ...BANDS[1], night_cents: null }, BANDS[2]])).toMatch(/monto por noche/);
  });

  it("gratis, monto fijo o como adulto; sin tramos no cambian nada", () => {
    const kids = childEffects(BANDS, [1, 5, 14]);
    expect(kids).toEqual({ asAdult: 1, fixedCents: 10000 });
    expect(childEffects([], [1, 5, 14])).toEqual({ asAdult: 0, fixedCents: 0 });
    if ("error" in kids) throw new Error("no debería fallar");
    expect(stayPrice(BY_OCCUPANCY, "2099-01-05", "2099-01-06", 2, FRI_SAT, kids).total).toBe(65000 + 10000);
    expect(stayPrice(EXTRA, "2099-01-05", "2099-01-06", 2, FRI_SAT, kids).total).toBe(10000 + 2 * 3000 + 10000);
  });

  it("edades del formulario", () => {
    expect(parseAges(["5", "14"])).toEqual([5, 14]);
    expect(parseAges(["5, 14", ""])).toEqual([5, 14]);
    expect(parseAges(["18"])).toBeNull();
  });
});

describe("textos", () => {
  it("resume tramos y menores en lenguaje simple", () => {
    expect(tiersSummary(TIERS)).toBe("1-2 pers. $500 · 3 $650 · 4 $750");
    expect(tiersSummary(TIERS, true)).toBe("1-2 pers. $600 · 3 $650 · 4 $900");
    expect(childBandsSummary(BANDS)).toBe("0 a 2 años: gratis · 3 a 11 años: $100 por noche · 12 a 17 años: como adulto");
  });
});
