import { describe, expect, it } from "vitest";

import { montoPesosCsv, toReportCSV } from "@/lib/report-csv";
import type { ReportData } from "@/lib/reports";

describe("montoPesosCsv", () => {
  it("pasa de centavos a pesos con 2 decimales y punto decimal", () => {
    expect(montoPesosCsv(123450)).toBe("1234.50");
    expect(montoPesosCsv(100000)).toBe("1000.00");
    expect(montoPesosCsv(0)).toBe("0.00");
    expect(montoPesosCsv(-25000)).toBe("-250.00");
    expect(montoPesosCsv(1)).toBe("0.01");
  });

  it("acepta los centavos como texto (como los devuelven los RPC)", () => {
    expect(montoPesosCsv("98765")).toBe("987.65");
  });
});

describe("toReportCSV", () => {
  it("escribe los importes en pesos, con las mismas secciones, filas y orden", () => {
    const report = {
      revenue: { revenue_cents: 249600000, collected_cents: 198000050 },
      arrivals: [{ day: "2026-12-16", arrivals: 3, departures: 2 }],
      owner: {
        days: 7,
        rooms: 10,
        available_room_nights: 70,
        revenue_cents: 240000000,
        nights_sold: 52,
        bookings_count: 20,
        occupancy_pct: 74.3,
        // Los RPC pueden devolver los centavos como texto.
        adr_cents: "4800000" as unknown as number,
        revpar_cents: 3565700,
        cancellations: 2,
        avg_stay_nights: 2.6,
        by_origin: [
          { origin: "Web", bookings: 9, nights: 24, revenue_cents: 115200000 },
          { origin: "Mostrador", bookings: 7, nights: 18, revenue_cents: "86400000" as unknown as number },
        ],
        daily: [
          { day: "2026-12-16", occupied: 6, total: 10, occupancy_pct: 60 },
          { day: "2026-12-17", occupied: 7, total: 10, occupancy_pct: 70 },
        ],
        previous: {
          revenue_cents: 0,
          nights_sold: 0,
          bookings_count: 0,
          occupancy_pct: 0,
          adr_cents: 0,
          revpar_cents: 0,
          cancellations: 0,
          avg_stay_nights: 0,
        },
      },
    } satisfies ReportData;

    const csv = toReportCSV(report);
    const lines = csv.split("\n");

    // Los 6 importes monetarios van en pesos con 2 decimales (antes: centavos crudos).
    expect(lines).toContain("Ingresos,2496000.00");
    expect(lines).toContain("Cobros,1980000.50");
    expect(lines).toContain("Tarifa promedio por noche ocupada,48000.00");
    expect(lines).toContain("Ingreso por habitación disponible,35657.00");
    expect(lines).toContain("Ingreso por reservas prorrateado,2400000.00");
    expect(lines).toContain("Web,9,24,1152000.00");
    expect(lines).toContain("Mostrador,7,18,864000.00");

    // El resto queda idéntico: encabezados, orden y valores no monetarios.
    expect(lines[0]).toBe("Métrica,Valor");
    expect(lines).toContain("2026-12-16,6,10,60%");
    expect(lines).toContain("2026-12-16,3,2");
    expect(lines).toContain("Ocupación %,65");
    expect(lines).toContain("Noches vendidas,52");
    expect(lines).toContain("Estadía promedio (noches),2.6");
    expect(csv).not.toContain("249600000");
    expect(csv).not.toContain("$");
  });
});
