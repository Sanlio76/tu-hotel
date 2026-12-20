import { describe, expect, it } from "vitest";

import { hotelDayBounds } from "@/lib/hotel-day-bounds";

const AR = "America/Argentina/Buenos_Aires";
const KIRITIMATI = "Pacific/Kiritimati"; // UTC+14

function inside(atIso: string, from: Date, toExclusive: Date): boolean {
  const at = new Date(atIso).getTime();
  return at >= from.getTime() && at < toExclusive.getTime();
}

describe("hotelDayBounds", () => {
  it("Argentina (UTC−3): la ventana del 2027-03-01 va de 03:00Z a 03:00Z del día siguiente", () => {
    const { from, toExclusive } = hotelDayBounds(AR, "2027-03-01", "2027-03-01");
    expect(from.toISOString()).toBe("2027-03-01T03:00:00.000Z");
    expect(toExclusive.toISOString()).toBe("2027-03-02T03:00:00.000Z");
  });

  it("23:30 AR (02:30Z del día siguiente) cae dentro del día local; 00:10 AR (03:10Z) en el siguiente", () => {
    const day1 = hotelDayBounds(AR, "2027-03-01", "2027-03-01");
    const day2 = hotelDayBounds(AR, "2027-03-02", "2027-03-02");
    expect(inside("2027-03-02T02:30:00Z", day1.from, day1.toExclusive)).toBe(true);
    expect(inside("2027-03-02T02:30:00Z", day2.from, day2.toExclusive)).toBe(false);
    expect(inside("2027-03-02T03:10:00Z", day2.from, day2.toExclusive)).toBe(true);
    expect(inside("2027-03-02T03:10:00Z", day1.from, day1.toExclusive)).toBe(false);
  });

  it("Kiritimati (UTC+14): la ventana corre −14 h respecto de UTC, ni AR ni UTC fijos", () => {
    const { from, toExclusive } = hotelDayBounds(KIRITIMATI, "2027-03-01", "2027-03-01");
    expect(from.toISOString()).toBe("2027-02-28T10:00:00.000Z");
    expect(toExclusive.toISOString()).toBe("2027-03-01T10:00:00.000Z");
    // 23:30 local del 01/03 = 09:30Z del 01/03; 00:10 local del 02/03 = 10:10Z del 01/03.
    expect(inside("2027-03-01T09:30:00Z", from, toExclusive)).toBe(true);
    expect(inside("2027-03-01T10:10:00Z", from, toExclusive)).toBe(false);
  });

  it("rango de varios días: toExclusive es la medianoche local posterior al último día", () => {
    const { from, toExclusive } = hotelDayBounds(AR, "2027-03-01", "2027-03-03");
    expect(from.toISOString()).toBe("2027-03-01T03:00:00.000Z");
    expect(toExclusive.toISOString()).toBe("2027-03-04T03:00:00.000Z");
  });

  it("sin zona o con zona inválida cae a medianoche UTC", () => {
    for (const tz of [undefined, null, "", "No/Existe"]) {
      const { from, toExclusive } = hotelDayBounds(tz, "2027-03-01", "2027-03-01");
      expect(from.toISOString()).toBe("2027-03-01T00:00:00.000Z");
      expect(toExclusive.toISOString()).toBe("2027-03-02T00:00:00.000Z");
    }
  });
});
