import { describe, expect, it } from "vitest";

import { chargedTonight } from "@/lib/room-prices";

describe("chargedTonight (D-203)", () => {
  // 2026-12-18 es viernes; 2026-12-16, miércoles.
  it("entre semana cobra la noche; en fin de semana, la de fin de semana", () => {
    const prices = { night_cents: 13_000_000, weekend_night_cents: 15_000_000 };
    expect(chargedTonight(prices, [5, 6], "2026-12-16")).toEqual({ cents: 13_000_000, weekend: false });
    expect(chargedTonight(prices, [5, 6], "2026-12-18")).toEqual({ cents: 15_000_000, weekend: true });
  });

  it("sin precio de fin de semana, la de semana", () => {
    expect(chargedTonight({ night_cents: 100, weekend_night_cents: null }, [5, 6], "2026-12-18")).toEqual({
      cents: 100,
      weekend: true,
    });
  });
});
