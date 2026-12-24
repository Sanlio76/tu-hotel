import { describe, expect, it } from "vitest";

import {
  normalizeWithdrawalContact,
  withdrawalAnticipation,
  withdrawalAnticipationLabel,
  withdrawalDeadlineLabel,
} from "../../src/lib/withdrawal";

describe("normalizeWithdrawalContact", () => {
  it("email a minúsculas y teléfono solo dígitos (igual que la RPC)", () => {
    expect(normalizeWithdrawalContact("email", "  HuEsped@Ejemplo.COM ")).toBe("huesped@ejemplo.com");
    expect(normalizeWithdrawalContact("phone", "+54 9 2241 52-6427")).toBe("5492241526427");
  });
});

describe("withdrawalDeadlineLabel (art. 5)", () => {
  const created = "2026-12-24T10:00:00Z";

  it("cuenta lo que falta dentro de las 24 h", () => {
    expect(withdrawalDeadlineLabel(created, new Date("2026-12-24T18:00:00Z"))).toBe(
      "Quedan 16 h del plazo de 24 h",
    );
    expect(withdrawalDeadlineLabel(created, new Date("2026-12-24T19:30:00Z"))).toBe(
      "Quedan 14,5 h del plazo de 24 h",
    );
  });

  it("marca el vencimiento después de las 24 h", () => {
    expect(withdrawalDeadlineLabel(created, new Date("2026-12-25T12:00:00Z"))).toBe(
      "Pasaron 2 h del plazo de 24 h",
    );
    expect(withdrawalDeadlineLabel(created, new Date("2026-12-25T12:00:00Z"), "en")).toBe(
      "2 h past the 24-hour window",
    );
  });
});

describe("withdrawalAnticipation (art. 2 inc. c)", () => {
  it("más de 24 h antes del check-in vs menos de 24 h (sin opciones, UTC)", () => {
    expect(withdrawalAnticipation("2026-12-27", "2026-12-24T10:00:00Z")).toBe("more24");
    expect(withdrawalAnticipation("2026-12-25", "2026-12-24T10:00:00Z")).toBe("less24");
    expect(withdrawalAnticipation("2026-12-25", "2026-12-24T00:00:00Z")).toBe("more24");
    expect(withdrawalAnticipation(null, "2026-12-24T10:00:00Z")).toBeNull();
  });

  it("con hora de ingreso y zona del hotel: 24 h exactas cuentan como «más de 24 h»", () => {
    // Ingreso 10/01 15:00 en Buenos Aires (UTC-3) = 18:00Z. Pedido 09/01 18:00Z = exactas 24 h.
    const opts = { checkInTime: "15:00", timeZone: "America/Argentina/Buenos_Aires" };
    expect(withdrawalAnticipation("2027-01-10", "2027-01-09T18:00:00Z", opts)).toBe("more24");
    expect(withdrawalAnticipation("2027-01-10", "2027-01-09T18:00:01Z", opts)).toBe("less24");
  });

  it("pedido a las 23:00 locales de la víspera: menos de 24 h", () => {
    // 23:00 del 09/01 en Buenos Aires = 02:00Z del 10/01; faltan 16 h para las 15:00 locales.
    const opts = { checkInTime: "15:00", timeZone: "America/Argentina/Buenos_Aires" };
    expect(withdrawalAnticipation("2027-01-10", "2027-01-10T02:00:00Z", opts)).toBe("less24");
  });

  it("sin hora de ingreso usa las 00:00 locales del día", () => {
    // Ingreso 10/01 00:00 en Buenos Aires = 03:00Z; pedido 09/01 03:00Z = exactas 24 h.
    expect(
      withdrawalAnticipation("2027-01-10", "2027-01-09T03:00:00Z", {
        timeZone: "America/Argentina/Buenos_Aires",
      }),
    ).toBe("more24");
    expect(
      withdrawalAnticipation("2027-01-10", "2027-01-09T03:00:01Z", {
        checkInTime: null,
        timeZone: "America/Argentina/Buenos_Aires",
      }),
    ).toBe("less24");
  });

  it("otra zona horaria (Auckland, UTC+13 en enero): el borde corre al revés", () => {
    // Ingreso 10/01 15:00 NZDT = 02:00Z del 10/01. Pedido 09/01 02:00Z = exactas 24 h.
    const opts = { checkInTime: "15:00", timeZone: "Pacific/Auckland" };
    expect(withdrawalAnticipation("2027-01-10", "2027-01-09T02:00:00Z", opts)).toBe("more24");
    // Medianoche UTC del 09/01 ya es tarde local (13:00 del 09/01): 13 h hasta el ingreso.
    expect(withdrawalAnticipation("2027-01-10", "2027-01-09T13:00:00Z", opts)).toBe("less24");
  });

  it("etiquetas ES/EN", () => {
    expect(withdrawalAnticipationLabel("more24")).toContain("más de 24 h");
    expect(withdrawalAnticipationLabel("less24", "en")).toContain("less than 24 hours");
    expect(withdrawalAnticipationLabel(null)).toBeNull();
  });
});
