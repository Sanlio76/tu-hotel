import { describe, expect, it } from "vitest";

import { formatMoney, titleCaseName } from "@/lib/format";

describe("formatMoney", () => {
  it("montos enteros sin decimales", () => {
    expect(formatMoney(1000000)).toBe("$ 10.000");
    expect(formatMoney(500)).toBe("$ 5");
  });

  it("con centavos muestra dos decimales", () => {
    expect(formatMoney(123450)).toBe("$ 1.234,50");
  });

  it("el cero nunca lleva signo", () => {
    expect(formatMoney(0)).toBe("$ 0");
    expect(formatMoney(-0)).toBe("$ 0");
  });

  it("negativos distintos de cero conservan el signo", () => {
    expect(formatMoney(-25000)).toBe("-$ 250");
  });
});

describe("titleCaseName", () => {
  it("pasa a Capitalización de Título sin tocar el guardado", () => {
    const tc = (s: string | null) => titleCaseName(s).normalize("NFC");
    expect(tc("MARÍA GÓMEZ")).toBe("María Gómez".normalize("NFC"));
    expect(tc("maría gomez")).toBe("María Gomez".normalize("NFC"));
    expect(tc("  Juan   PÉREZ ")).toBe("Juan Pérez".normalize("NFC"));
    expect(tc("")).toBe("");
    expect(tc(null)).toBe("");
  });
});
