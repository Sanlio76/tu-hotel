import { describe, expect, it } from "vitest";

import {
  asMixedStayRule,
  isoWeekday,
  stayNights,
  stayPrice,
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
});
