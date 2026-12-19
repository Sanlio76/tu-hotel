import { describe, expect, it } from "vitest";

import {
  classifyReceptionBooking,
  daysBetweenDates,
  nextDateString,
  receptionListBadge,
} from "@/lib/reception-lists";

// «Hoy» siempre lo resuelve el llamador en la zona del hotel (hotelToday).
// Casos con zona ≠ UTC: p. ej. el instante 2026-12-17T01:30Z en Buenos Aires
// todavía es 16/12, así que una reserva con ingreso 17/12 es «mañana» allá.
const TODAY = "2026-12-17";

describe("clasificación de pestañas de Recepción", () => {
  it("Llegadas: confirmadas de hoy y de antes (atrasadas no se pierden)", () => {
    expect(
      classifyReceptionBooking({ status: "confirmed", check_in: TODAY, check_out: "2026-12-19" }, TODAY),
    ).toBe("arrivals");
    expect(
      classifyReceptionBooking({ status: "confirmed", check_in: "2026-12-15", check_out: "2026-12-19" }, TODAY),
    ).toBe("arrivals");
  });

  it("Llegan pronto sigue siendo solo mañana; más adelante, ninguna lista", () => {
    expect(
      classifyReceptionBooking({ status: "confirmed", check_in: "2026-12-18", check_out: "2026-12-20" }, TODAY),
    ).toBe("arrivingSoon");
    expect(
      classifyReceptionBooking({ status: "confirmed", check_in: "2026-12-20", check_out: "2026-12-22" }, TODAY),
    ).toBeNull();
  });

  it("Salidas: en casa con salida hoy o vencida", () => {
    expect(
      classifyReceptionBooking({ status: "checked_in", check_in: "2026-12-15", check_out: TODAY }, TODAY),
    ).toBe("departures");
    expect(
      classifyReceptionBooking({ status: "checked_in", check_in: "2026-12-10", check_out: "2026-12-16" }, TODAY),
    ).toBe("departures");
  });

  it("En casa: salida posterior a hoy, incluido el ingreso anticipado", () => {
    expect(
      classifyReceptionBooking({ status: "checked_in", check_in: "2026-12-16", check_out: "2026-12-19" }, TODAY),
    ).toBe("inHouse");
    expect(
      classifyReceptionBooking({ status: "checked_in", check_in: "2026-12-18", check_out: "2026-12-21" }, TODAY),
    ).toBe("inHouse");
  });

  it("cada reserva cae en una sola lista (vencidas no duplican en En casa)", () => {
    const vencida = { status: "checked_in", check_in: "2026-12-14", check_out: "2026-12-16" };
    expect(classifyReceptionBooking(vencida, TODAY)).toBe("departures");
    expect(
      classifyReceptionBooking({ status: "pending", check_in: TODAY, check_out: "2026-12-19" }, TODAY),
    ).toBeNull();
    expect(
      classifyReceptionBooking({ status: "checked_out", check_in: "2026-12-10", check_out: TODAY }, TODAY),
    ).toBeNull();
  });

  it("medianoche en zona horaria distinta de UTC: manda el «hoy» del hotel", () => {
    // Son las 22:30 del 16/12 en Buenos Aires (17/12 01:30Z): hotelToday da
    // 2026-12-16, y con ese hoy la reserva del 17/12 todavía no es llegada.
    const hoyBA = "2026-12-16";
    expect(
      classifyReceptionBooking({ status: "confirmed", check_in: "2026-12-17", check_out: "2026-12-19" }, hoyBA),
    ).toBe("arrivingSoon");
    expect(
      classifyReceptionBooking({ status: "confirmed", check_in: "2026-12-16", check_out: "2026-12-19" }, hoyBA),
    ).toBe("arrivals");
    expect(
      classifyReceptionBooking({ status: "checked_in", check_in: "2026-12-14", check_out: "2026-12-16" }, hoyBA),
    ).toBe("departures");
  });
});

describe("etiquetas de la tarjeta", () => {
  it("ingreso atrasado: singular y plural, y hoy no lleva etiqueta", () => {
    expect(
      receptionListBadge({ status: "confirmed", check_in: "2026-12-16", check_out: "2026-12-19" }, TODAY),
    ).toBe("Ingreso atrasado · hace 1 día");
    expect(
      receptionListBadge({ status: "confirmed", check_in: "2026-12-14", check_out: "2026-12-19" }, TODAY),
    ).toBe("Ingreso atrasado · hace 3 días");
    expect(
      receptionListBadge({ status: "confirmed", check_in: TODAY, check_out: "2026-12-19" }, TODAY),
    ).toBeNull();
  });

  it("salida vencida: singular y plural, y la de hoy no lleva etiqueta", () => {
    expect(
      receptionListBadge({ status: "checked_in", check_in: "2026-12-14", check_out: "2026-12-16" }, TODAY),
    ).toBe("Salida vencida · hace 1 día");
    expect(
      receptionListBadge({ status: "checked_in", check_in: "2026-12-10", check_out: "2026-12-15" }, TODAY),
    ).toBe("Salida vencida · hace 2 días");
    expect(
      receptionListBadge({ status: "checked_in", check_in: "2026-12-15", check_out: TODAY }, TODAY),
    ).toBeNull();
  });

  it("ingreso anticipado solo en En casa con ingreso futuro", () => {
    expect(
      receptionListBadge({ status: "checked_in", check_in: "2026-12-19", check_out: "2026-12-22" }, TODAY),
    ).toBe("Ingreso anticipado");
    expect(
      receptionListBadge({ status: "checked_in", check_in: TODAY, check_out: "2026-12-20" }, TODAY),
    ).toBeNull();
    expect(
      receptionListBadge({ status: "confirmed", check_in: "2026-12-18", check_out: "2026-12-20" }, TODAY),
    ).toBeNull();
  });
});

describe("fechas", () => {
  it("daysBetweenDates: mismo día, meses, años y bisiesto", () => {
    expect(daysBetweenDates(TODAY, TODAY)).toBe(0);
    expect(daysBetweenDates("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetweenDates("2028-02-28", "2028-03-01")).toBe(2);
    expect(daysBetweenDates("2026-12-17", "2026-12-10")).toBe(-7);
    expect(daysBetweenDates("no-fecha", TODAY)).toBe(0);
  });

  it("nextDateString cruza meses y años", () => {
    expect(nextDateString("2026-12-31")).toBe("2027-01-01");
    expect(nextDateString("2028-02-28")).toBe("2028-02-29");
    expect(nextDateString(TODAY)).toBe("2026-12-18");
  });
});
