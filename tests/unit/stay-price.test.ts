import { describe, expect, it } from "vitest";

import {
  asMixedStayRule,
  isoWeekday,
  promoSavingsCents,
  stayNights,
  stayPrice,
  withoutPromoCents,
  type NightPrices,
} from "@/lib/stay-price";

// 2099-01-02 es viernes; 2099-01-05, lunes.
const PRICES: NightPrices = {
  weekdayNight: 10000,
  weekdayExtra: 3000,
  weekendNight: 15000,
  weekendExtra: 0,
};
const FRI_SAT = { weekendNights: [5, 6], rule: "per_night" as const };

describe("stayPrice (D-199, E.130)", () => {
  it("días ISO y noches de la estadía", () => {
    expect(isoWeekday("2099-01-02")).toBe(5);
    expect(isoWeekday("2099-01-04")).toBe(7);
    expect(stayNights("2099-01-02", "2099-01-05")).toEqual([
      "2099-01-02",
      "2099-01-03",
      "2099-01-04",
    ]);
  });

  it("sin fin de semana cargado da lo mismo que antes", () => {
    const flat = { ...PRICES, weekendNight: 10000, weekendExtra: 3000 };
    expect(stayPrice(flat, "2099-01-01", "2099-01-05", null, FRI_SAT).total).toBe(40000);
    // Web: (noche + extra × personas de más) × noches.
    expect(stayPrice(flat, "2099-01-01", "2099-01-05", 3, FRI_SAT).total).toBe(
      (10000 + 3000 * 2) * 4,
    );
  });

  it("cada noche con su precio: jueves a lunes = 2 de semana + 2 de fin de semana", () => {
    const r = stayPrice(PRICES, "2099-01-01", "2099-01-05", null, FRI_SAT);
    expect(r).toEqual({ total: 10000 * 2 + 15000 * 2, nights: 4, weekendNights: 2, missingTier: false });
  });

  it("persona extra 0 en fin de semana = igual a la noche de fin de semana", () => {
    const r = stayPrice(PRICES, "2099-01-02", "2099-01-03", 2, FRI_SAT);
    expect(r.total).toBe(15000 + 15000);
  });

  it("estadía mixta: toda a precio de semana o toda a precio de fin de semana", () => {
    expect(
      stayPrice(PRICES, "2099-01-01", "2099-01-05", null, { ...FRI_SAT, rule: "all_weekday" }).total,
    ).toBe(40000);
    expect(
      stayPrice(PRICES, "2099-01-01", "2099-01-05", null, { ...FRI_SAT, rule: "all_weekend" }).total,
    ).toBe(60000);
  });

  it("la regla solo aplica si la estadía es mixta", () => {
    expect(
      stayPrice(PRICES, "2099-01-02", "2099-01-04", null, { ...FRI_SAT, rule: "all_weekday" }).total,
    ).toBe(30000);
  });

  it("el hotel elige sus noches (p. ej. también el domingo)", () => {
    const r = stayPrice(PRICES, "2099-01-02", "2099-01-05", null, {
      weekendNights: [5, 6, 7],
      rule: "per_night",
    });
    expect(r.total).toBe(45000);
  });

  it("valor desconocido de regla = cada noche con su precio", () => {
    expect(asMixedStayRule("x")).toBe("per_night");
    expect(asMixedStayRule("all_weekend")).toBe("all_weekend");
  });

  it("extras (0137): por estadía una vez y por noche por cada noche, sin importar personas", () => {
    const extras = { perStayCents: 250000, perNightCents: 500000 };
    expect(stayPrice(PRICES, "2099-01-05", "2099-01-06", 1, FRI_SAT, undefined, extras).total).toBe(760000);
    expect(stayPrice(PRICES, "2099-01-05", "2099-01-08", 1, FRI_SAT, undefined, extras).total).toBe(1780000);
    expect(stayPrice(PRICES, "2099-01-05", "2099-01-06", 2, FRI_SAT, undefined, extras).total).toBe(763000);
    // Sin extras (default), igual que antes.
    expect(stayPrice(PRICES, "2099-01-05", "2099-01-06", 1, FRI_SAT).total).toBe(10000);
  });
});

describe("presentación con extras y promo (0137)", () => {
  it("sin promo ni extras: sin promo = normal y ahorro 0", () => {
    const q = { totalCents: 30000, normalCents: 30000 };
    expect(withoutPromoCents(q)).toBe(30000);
    expect(promoSavingsCents(q)).toBe(0);
  });

  it("con promo y sin extras: el tachado es el normal y ahorra la diferencia", () => {
    const q = { totalCents: 27000, normalCents: 30000 };
    expect(withoutPromoCents(q)).toBe(30000);
    expect(promoSavingsCents(q)).toBe(3000);
  });

  it("con extras y sin promo: sin promo suma los extras y no hay ahorro", () => {
    const q = { totalCents: 760000, normalCents: 10000, extrasPerStayCents: 250000, extrasPerNightCents: 500000 };
    expect(withoutPromoCents(q)).toBe(760000);
    expect(promoSavingsCents(q)).toBe(0);
  });

  it("con promo y extras: la promo solo descuenta lo nocturno (ahorro sobre normal, extras enteros)", () => {
    // Noche 10000 con 10% dto = 9000; extras 250000 + 500000 sin descontar.
    const q = { totalCents: 759000, normalCents: 10000, extrasPerStayCents: 250000, extrasPerNightCents: 500000 };
    expect(withoutPromoCents(q)).toBe(760000);
    expect(promoSavingsCents(q)).toBe(1000);
  });

  it("normal null (sin precio) => sin promo null y ahorro 0; extras null cuentan 0", () => {
    expect(withoutPromoCents({ totalCents: 0, normalCents: null, extrasPerStayCents: 250000 })).toBeNull();
    expect(promoSavingsCents({ totalCents: 0, normalCents: null })).toBe(0);
    expect(
      withoutPromoCents({ totalCents: 10000, normalCents: 10000, extrasPerStayCents: null, extrasPerNightCents: null }),
    ).toBe(10000);
  });
});
