import { describe, expect, it } from "vitest";

import { currentLines } from "@/lib/booking-lines";

const split = [
  { room: "201", check_in: "2026-12-10", check_out: "2026-12-12", status: "confirmed" },
  { room: "202", check_in: "2026-12-12", check_out: "2026-12-15", status: "confirmed" },
];

describe("líneas vigentes de una reserva", () => {
  it("después de un traslado muestra la habitación de hoy", () => {
    expect(currentLines(split, "2026-12-11").map((l) => l.room)).toEqual(["201"]);
    expect(currentLines(split, "2026-12-12").map((l) => l.room)).toEqual(["202"]);
  });

  it("antes de llegar muestra el primer tramo; el día de salida, el último", () => {
    expect(currentLines(split, "2026-12-01").map((l) => l.room)).toEqual(["201"]);
    expect(currentLines(split, "2026-12-15").map((l) => l.room)).toEqual(["202"]);
  });

  it("varias habitaciones a la vez y canceladas", () => {
    const multi = [
      { room: "101", check_in: "2026-12-10", check_out: "2026-12-12", status: "confirmed" },
      { room: "102", check_in: "2026-12-10", check_out: "2026-12-12", status: "confirmed" },
      { room: "103", check_in: "2026-12-10", check_out: "2026-12-12", status: "cancelled" },
    ];
    expect(currentLines(multi, "2026-12-11").map((l) => l.room)).toEqual(["101", "102"]);
  });

  it("sin fechas en la consulta devuelve todas las activas", () => {
    expect(currentLines([{ room: "1" }, { room: "2", status: "cancelled" }], "2026-12-11")).toEqual([{ room: "1" }]);
  });
});
