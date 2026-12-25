import { describe, expect, it } from "vitest";

import { resolvePosiCommit } from "../../src/app/(studio)/dashboard/[hotelId]/website/properties-posi-grid";

describe("resolvePosiCommit (grilla X/Y/Giro/Ancho/Alto)", () => {
  it("un campo vacío vuelve al valor anterior (no aplica 0)", () => {
    expect(resolvePosiCommit("", 120)).toBe(120);
    expect(resolvePosiCommit("   ", 120)).toBe(120);
  });

  it("un texto inválido vuelve al anterior", () => {
    expect(resolvePosiCommit("abc", 45)).toBe(45);
    expect(resolvePosiCommit("-", 45)).toBe(45);
  });

  it("los negativos y los números de 4 cifras se aplican enteros", () => {
    expect(resolvePosiCommit("-120", 0)).toBe(-120);
    expect(resolvePosiCommit("1234", 0)).toBe(1234);
    expect(resolvePosiCommit(" 250 ", 0)).toBe(250);
  });

  it("los límites se aplican y el campo mostrará el valor aplicado", () => {
    expect(resolvePosiCommit("5", 100, { min: 24 })).toBe(24);
    expect(resolvePosiCommit("270", 0, { min: -180, max: 180 })).toBe(180);
    expect(resolvePosiCommit("-270", 0, { min: -180, max: 180 })).toBe(-180);
    expect(resolvePosiCommit("90", 0, { min: -180, max: 180 })).toBe(90);
  });
});
