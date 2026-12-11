import { describe, expect, it } from "vitest";

import { formatDateEsAr, formatStayRange } from "@/lib/date-format";

describe("formatDateEsAr", () => {
  it("formatea con día, mes abreviado y año", () => {
    expect(formatDateEsAr("2028-01-05")).toBe("5 ene 2028");
  });

  it("devuelve el valor tal cual si no es una fecha ISO", () => {
    expect(formatDateEsAr("próximamente")).toBe("próximamente");
  });
});

describe("formatStayRange", () => {
  it("una noche, mismo año: año solo al final", () => {
    expect(formatStayRange("2028-01-05", "2028-01-06")).toBe(
      "5 ene → 6 ene 2028 · 1 noche",
    );
  });

  it("varias noches quedan en plural", () => {
    expect(formatStayRange("2028-01-05", "2028-01-08")).toBe(
      "5 ene → 8 ene 2028 · 3 noches",
    );
  });

  it("si cruza de año, el inicio también lleva año", () => {
    expect(formatStayRange("2027-12-30", "2028-01-02")).toBe(
      "30 dic 2027 → 2 ene 2028 · 3 noches",
    );
  });
});
