import { describe, expect, it } from "vitest";

import { isValidStayRange, unavailableRooms } from "@/lib/room-availability";

const rooms = ["r101", "r102", "r103"];

describe("disponibilidad en Nueva reserva (H16)", () => {
  it("rango inválido: no marca nada", () => {
    expect(isValidStayRange("2026-12-14", "2026-12-12")).toBe(false);
    expect(isValidStayRange("", "2026-12-12")).toBe(false);
    expect(unavailableRooms(rooms, "2026-12-14", "2026-12-12", [{ roomId: "r101", checkIn: "2026-12-01", checkOut: "2026-12-31" }], []).size).toBe(0);
  });

  it("reserva superpuesta: ocupada con el código; las fechas que solo se tocan no chocan", () => {
    const booked = [{ roomId: "r101", checkIn: "2026-12-12", checkOut: "2026-12-14", bookingCode: "RG-000329" }];
    const map = unavailableRooms(rooms, "2026-12-13", "2026-12-15", booked, []);
    expect(map.get("r101")).toEqual({ kind: "booked", label: "Ocupada · RG-000329" });
    expect(map.has("r102")).toBe(false);
    // Salida el 14 y nueva entrada el 14: libre.
    expect(unavailableRooms(rooms, "2026-12-14", "2026-12-16", booked, []).size).toBe(0);
    // Sin permiso para ver reservas: sin código.
    const sinCodigo = unavailableRooms(rooms, "2026-12-13", "2026-12-15", [{ ...booked[0], bookingCode: null }], []);
    expect(sinCodigo.get("r101")?.label).toBe("Ocupada");
  });

  it("bloqueos: de una habitación o de todo el hotel; el bloqueo gana sobre la reserva", () => {
    const blocks = [{ roomId: "r101", checkIn: "2026-12-24", checkOut: "2026-12-27", reason: "Jose" }];
    const booked = [{ roomId: "r101", checkIn: "2026-12-24", checkOut: "2026-12-26", bookingCode: "RG-1" }];
    const map = unavailableRooms(rooms, "2026-12-24", "2026-12-26", booked, blocks);
    expect(map.get("r101")).toEqual({ kind: "blocked", label: "Bloqueada · Jose" });

    const hotel = unavailableRooms(rooms, "2027-01-01", "2027-01-02", [], [
      { roomId: null, checkIn: "2027-01-01", checkOut: "2027-01-03", reason: "Cierre anual" },
    ]);
    expect([...hotel.keys()].sort()).toEqual(rooms);
    expect(hotel.get("r103")?.label).toBe("Bloqueo de todo el hotel · Cierre anual");
  });

  it("ignora habitaciones fuera de la lista", () => {
    const map = unavailableRooms(["r102"], "2026-12-13", "2026-12-15", [
      { roomId: "r101", checkIn: "2026-12-12", checkOut: "2026-12-14" },
    ], [{ roomId: "otra", checkIn: "2026-12-13", checkOut: "2026-12-14" }]);
    expect(map.size).toBe(0);
  });
});
