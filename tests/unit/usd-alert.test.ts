import { describe, expect, it } from "vitest";

import {
  asUsdKind,
  checkRate,
  deriveReferenceUsdCents,
  parseDolarApi,
  pickQuote,
  type UsdQuote,
} from "@/lib/usd-alert";

const quote: UsdQuote = { sellCents: 165_500, source: "dolarapi", quotedAt: "2026-12-11T18:55:00.000Z" };

describe("parseDolarApi (E.132)", () => {
  it("toma los tipos conocidos y descarta filas inválidas", () => {
    const rows = parseDolarApi([
      { casa: "oficial", compra: 1605, venta: 1655, fechaActualizacion: "2026-12-11T18:55:00.000Z" },
      { casa: "bolsa", compra: 1650.8, venta: 1665.4, fechaActualizacion: "2026-12-13T21:01:00.000Z" },
      { casa: "desconocido", venta: 10, fechaActualizacion: "2026-12-13T21:01:00.000Z" },
      { casa: "blue", venta: "no", fechaActualizacion: "2026-12-13T21:01:00.000Z" },
      { casa: "blue", venta: 1680, fechaActualizacion: "fecha rota" },
      null,
    ]);
    expect(rows).toEqual([
      { kind: "oficial", buy_cents: 160_500, sell_cents: 165_500, quoted_at: "2026-12-11T18:55:00.000Z" },
      { kind: "bolsa", buy_cents: 165_080, sell_cents: 166_540, quoted_at: "2026-12-13T21:01:00.000Z" },
    ]);
    expect(parseDolarApi({ error: true })).toEqual([]);
  });

  it("tipo desconocido vuelve a oficial", () => {
    expect(asUsdKind("blue")).toBe("blue");
    expect(asUsdKind("x")).toBe("oficial");
  });
});

describe("deriveReferenceUsdCents", () => {
  it("convierte el precio actual al dólar entero más cercano (mínimo US$ 1)", () => {
    // $165.500 por noche con dólar a $1.655 -> US$ 100 exactos.
    expect(deriveReferenceUsdCents(16_550_000, 165_500)).toBe(10_000);
    // $100.000 por noche con dólar a $1.000 -> US$ 100.
    expect(deriveReferenceUsdCents(10_000_000, 100_000)).toBe(10_000);
    // Redondeo al dólar más cercano y piso de US$ 1.
    expect(deriveReferenceUsdCents(1_654_000, 1_655_00)).toBe(1_000);
    expect(deriveReferenceUsdCents(50_000, 165_500)).toBe(100);
    expect(deriveReferenceUsdCents(0, 165_500)).toBe(0);
    expect(deriveReferenceUsdCents(10_000, 0)).toBe(0);
  });
});

describe("pickQuote", () => {
  it("usa la más nueva entre la fuente y la cargada a mano", () => {
    const auto = { sell_cents: 165_500, quoted_at: "2026-12-11T18:55:00.000Z" };
    expect(pickQuote(auto, { cents: null, at: null })?.source).toBe("dolarapi");
    expect(pickQuote(auto, { cents: 170_000, at: "2026-12-12T10:00:00.000Z" })?.source).toBe("manual");
    expect(pickQuote(auto, { cents: 170_000, at: "2026-12-01T10:00:00.000Z" })?.source).toBe("dolarapi");
    expect(pickQuote(null, { cents: 170_000, at: "2026-12-01T10:00:00.000Z" })?.sellCents).toBe(170_000);
    expect(pickQuote(null, { cents: null, at: null })).toBeNull();
  });
});

describe("checkRate", () => {
  it("sin referencia o sin cotización no avisa", () => {
    expect(checkRate(5_000_000, null, quote, 10)).toEqual({ status: "no_reference" });
    expect(checkRate(5_000_000, 3_000, null, 10)).toEqual({ status: "no_quote" });
  });

  it("dentro del margen está al día; fuera, desactualizada con sugerido redondeado a $100", () => {
    // US$ 30 × $1655 = $49.650.
    expect(checkRate(5_000_000, 3_000, quote, 10)).toEqual({
      status: "ok",
      suggestedCents: 4_970_000,
      diffPercent: 0.7,
    });
    expect(checkRate(4_000_000, 3_000, quote, 10)).toEqual({
      status: "outdated",
      suggestedCents: 4_970_000,
      diffPercent: -19.4,
    });
    // También avisa si quedó muy por encima.
    expect(checkRate(6_000_000, 3_000, quote, 10).status).toBe("outdated");
  });
});
