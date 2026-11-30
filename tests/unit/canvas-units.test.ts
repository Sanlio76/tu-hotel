import { describe, expect, it } from "vitest";

import { formatCm, PX_PER_CM } from "@/lib/canvas-units";

describe("canvas-units", () => {
  it("usa 96 px por pulgada", () => {
    expect(PX_PER_CM).toBeCloseTo(37.7952755906, 6);
  });

  it("formatea centímetros con un decimal", () => {
    expect(formatCm(PX_PER_CM)).toBe("1.0 cm");
    expect(formatCm(PX_PER_CM * 12.34)).toBe("12.3 cm");
    expect(formatCm(0)).toBe("0.0 cm");
  });
});
