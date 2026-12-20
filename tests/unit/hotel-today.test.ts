import { describe, expect, it } from "vitest";

import { hotelToday } from "@/lib/hotel-today";

describe("hotelToday", () => {
  it("a las 22:30 de Argentina (01:30 UTC del día siguiente) devuelve la fecha argentina", () => {
    const at = new Date("2028-01-06T01:30:00Z");
    expect(hotelToday("America/Argentina/Buenos_Aires", at)).toBe("2028-01-05");
  });

  it("a las 23:30 de Argentina (02:30 UTC del día siguiente) sigue siendo el día argentino", () => {
    const at = new Date("2028-01-06T02:30:00Z");
    expect(hotelToday("America/Argentina/Buenos_Aires", at)).toBe("2028-01-05");
  });

  it("a las 00:10 de Argentina (03:10 UTC) ya es el día argentino nuevo", () => {
    const at = new Date("2028-01-06T03:10:00Z");
    expect(hotelToday("America/Argentina/Buenos_Aires", at)).toBe("2028-01-06");
  });

  it("en UTC devuelve la fecha UTC", () => {
    const at = new Date("2028-01-06T01:30:00Z");
    expect(hotelToday("UTC", at)).toBe("2028-01-06");
  });

  it("sin zona o con zona inválida cae a UTC", () => {
    const at = new Date("2028-01-06T01:30:00Z");
    expect(hotelToday(undefined, at)).toBe("2028-01-06");
    expect(hotelToday("No/Existe", at)).toBe("2028-01-06");
  });
});
