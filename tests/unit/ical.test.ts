import { describe, expect, it } from "vitest";

import { toICS } from "@/lib/ical";

describe("toICS", () => {
  it("genera un evento válido", () => {
    const ics = toICS([
      {
        uid: "reserva-1",
        summary: "Doble - Huésped",
        start: "2026-12-01",
        end: "2026-12-03",
      },
    ]);

    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("UID:reserva-1");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261201");
    expect(ics).toContain("DTEND;VALUE=DATE:20261203");
    expect(ics).toContain("SUMMARY:Doble - Huésped");
  });

  it("escapa UID y normaliza CR/LF para no inyectar líneas ICS", () => {
    const ics = toICS([
      {
        uid: "uid\r\nX-UID-EVIL:1",
        summary: "A;B,C\r\nX-SUMMARY-EVIL:2",
        start: "2026-12-01",
        end: "2026-12-02",
      },
    ]);

    expect(ics).toContain("UID:uid\\nX-UID-EVIL:1");
    expect(ics).toContain("SUMMARY:A\\;B\\,C\\nX-SUMMARY-EVIL:2");

    const injected = ics
      .split("\r\n")
      .filter((line) => line.startsWith("X-UID-EVIL") || line.startsWith("X-SUMMARY-EVIL"));
    expect(injected).toEqual([]);
  });

  it("escapa barras inversas conservando el orden de escape", () => {
    const ics = toICS([
      {
        uid: "a\\b",
        summary: "ruta \\; cierre",
        start: "2026-12-01",
        end: "2026-12-02",
      },
    ]);

    expect(ics).toContain("UID:a\\\\b");
    expect(ics).toContain(String.raw`SUMMARY:ruta \\\; cierre`);
  });
});
