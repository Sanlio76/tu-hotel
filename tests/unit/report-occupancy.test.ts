import { describe, expect, it } from "vitest";

import { occupancyPct } from "@/lib/reports";

describe("occupancyPct (cifra única de ocupación, Paquete 20 Fase C)", () => {
  it("suma ocupadas sobre disponibles de todos los días", () => {
    // 0+0+2+2+3+3+0 = 10 de 7 × 6 = 42 → 23,81 %
    const daily = [0, 0, 2, 2, 3, 3, 0].map((occupied) => ({ occupied, total: 6 }));
    expect(occupancyPct(daily)).toBe(23.81);
  });

  it("sin días o sin habitaciones da 0", () => {
    expect(occupancyPct([])).toBe(0);
    expect(occupancyPct([{ occupied: 0, total: 0 }])).toBe(0);
  });

  it("acepta los números como texto (jsonb de la base)", () => {
    expect(occupancyPct([{ occupied: "1" as unknown as number, total: "6" as unknown as number }])).toBe(16.67);
  });
});
