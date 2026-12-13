import { describe, expect, it } from "vitest";

import { describePromo, promoState, type PromoRow } from "@/lib/promos";

const base: PromoRow = {
  id: "p",
  name: "Combo",
  kind: "package",
  package_nights: 2,
  package_price_cents: 1500000,
  extra_nights: "extra_at_rate",
  discount_percent: null,
  date_basis: "stay",
  starts_on: null,
  ends_on: null,
  priority: 0,
  min_nights: null,
  created_at: "2026-12-13T00:00:00Z",
};

describe("promoState (E.131)", () => {
  it("sin vencimiento, por empezar, vigente, por vencer y vencida", () => {
    expect(promoState(base, "2026-12-13")).toEqual({ kind: "permanent" });
    expect(promoState({ starts_on: "2026-12-20", ends_on: null }, "2026-12-13")).toEqual({
      kind: "upcoming",
      startsIn: 7,
    });
    expect(promoState({ starts_on: null, ends_on: "2027-01-31" }, "2026-12-13")).toEqual({
      kind: "active",
      daysLeft: 49,
    });
    expect(promoState({ starts_on: null, ends_on: "2026-12-20" }, "2026-12-13")).toEqual({
      kind: "expiring",
      daysLeft: 7,
    });
    expect(promoState({ starts_on: null, ends_on: "2026-12-13" }, "2026-12-13")).toEqual({
      kind: "expiring",
      daysLeft: 0,
    });
    expect(promoState({ starts_on: null, ends_on: "2026-12-12" }, "2026-12-13")).toEqual({
      kind: "expired",
    });
  });
});

describe("describePromo", () => {
  it("paquete y descuento", () => {
    expect(describePromo(base)).toContain("Paquete de 2 noches");
    expect(describePromo(base)).toContain("sin vencimiento");
    expect(
      describePromo({
        ...base,
        kind: "discount",
        discount_percent: 10,
        date_basis: "booking",
        starts_on: "2026-12-01",
        ends_on: "2026-12-31",
        min_nights: 3,
      }),
    ).toBe("10 % de descuento · del 01/12/2026 al 31/12/2026 (por día de reserva) · prioridad 0 · desde 3 noches");
  });
});
