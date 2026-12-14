import { describe, expect, it } from "vitest";

import { MAX_ROOMS_PER_RANGE, roomCodeRange } from "@/lib/room-range";

describe("roomCodeRange (cargar varias habitaciones, E.137)", () => {
  it("arma los códigos del rango, ambos extremos incluidos", () => {
    expect(roomCodeRange("101", "105")).toEqual({ ok: true, codes: ["101", "102", "103", "104", "105"] });
    expect(roomCodeRange(" 7 ", "7")).toEqual({ ok: true, codes: ["7"] });
  });

  it("respeta los ceros a la izquierda de «Desde»", () => {
    expect(roomCodeRange("08", "11")).toEqual({ ok: true, codes: ["08", "09", "10", "11"] });
  });

  it("rechaza textos, negativos, decimales y rangos al revés", () => {
    for (const [a, b] of [["A1", "A5"], ["-1", "3"], ["1.5", "3"], ["", "3"]]) {
      expect(roomCodeRange(a, b).ok).toBe(false);
    }
    expect(roomCodeRange("110", "101")).toEqual({
      ok: false,
      error: "«Hasta» tiene que ser mayor o igual que «Desde».",
    });
  });

  it(`limita a ${MAX_ROOMS_PER_RANGE} por vez`, () => {
    expect(roomCodeRange("1", String(MAX_ROOMS_PER_RANGE))).toMatchObject({ ok: true });
    expect(roomCodeRange("1", String(MAX_ROOMS_PER_RANGE + 1))).toMatchObject({ ok: false });
  });
});
