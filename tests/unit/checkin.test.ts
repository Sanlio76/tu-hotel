import { describe, expect, it } from "vitest";

import {
  checkinPassPath,
  expectedGuests,
  parseGuestFields,
  receptionBookingPath,
} from "@/lib/checkin";

describe("expectedGuests", () => {
  it("suma adultos y niños", () => {
    expect(expectedGuests(3, 1)).toBe(4);
  });

  it("nunca baja de 1 ni sube de 20", () => {
    expect(expectedGuests(0)).toBe(1);
    expect(expectedGuests(-2)).toBe(1);
    expect(expectedGuests(18, 9)).toBe(20);
  });

  it("ignora valores inválidos", () => {
    expect(expectedGuests(Number.NaN, 2)).toBe(2);
  });
});

describe("parseGuestFields", () => {
  const fields: Record<string, string> = {
    guestName1: "  Ana Pérez ",
    documentType1: "DNI",
    documentNumber1: " 30111222 ",
    guestName2: "Luis",
    documentType2: "",
    documentNumber2: " ",
  };
  const get = (name: string) => fields[name] ?? "";

  it("lee y limpia los campos de cada persona", () => {
    expect(parseGuestFields(get, 2)).toEqual([
      { fullName: "Ana Pérez", documentType: "dni", documentNumber: "30111222" },
      { fullName: "Luis", documentType: null, documentNumber: null },
    ]);
  });

  it("devuelve exactamente la cantidad pedida", () => {
    expect(parseGuestFields(get, 3)).toHaveLength(3);
    expect(parseGuestFields(get, 3)[2]).toEqual({
      fullName: "",
      documentType: null,
      documentNumber: null,
    });
  });

  it("descarta tipos de documento desconocidos", () => {
    expect(
      parseGuestFields((name) => (name === "documentType1" ? "licencia" : ""), 1)[0]
        .documentType,
    ).toBeNull();
  });
});

describe("rutas del check-in", () => {
  it("arma el pase público con slug y token", () => {
    expect(checkinPassPath("demo", "abc")).toBe("/h/demo/checkin/abc");
  });

  it("arma la ruta de recepción con el código escapado", () => {
    expect(receptionBookingPath("h1", "RG 1")).toBe(
      "/dashboard/h1/reception?code=RG%201",
    );
  });
});
