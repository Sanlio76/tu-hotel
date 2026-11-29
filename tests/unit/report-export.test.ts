import { describe, expect, it } from "vitest";

import { isValidReportDate, safeReportFilename } from "@/lib/report-export";

describe("isValidReportDate", () => {
  it("acepta fechas ISO reales", () => {
    expect(isValidReportDate("2026-11-29")).toBe(true);
  });

  it("rechaza fechas inexistentes", () => {
    expect(isValidReportDate("2026-02-31")).toBe(false);
  });

  it("rechaza texto arbitrario", () => {
    expect(isValidReportDate("../../etc/passwd")).toBe(false);
    expect(isValidReportDate('2026-01-01"; rc=1')).toBe(false);
  });
});

describe("safeReportFilename", () => {
  it("genera un nombre seguro para CSV y PDF", () => {
    expect(safeReportFilename("2026-11-01", "2026-11-30", "csv")).toBe(
      "reporte-2026-11-01-2026-11-30.csv",
    );
    expect(safeReportFilename("2026-11-01", "2026-11-30", "pdf")).toBe(
      "reporte-2026-11-01-2026-11-30.pdf",
    );
  });

  it("devuelve null si algún parámetro no es una fecha", () => {
    expect(safeReportFilename("../../etc/passwd", "2026-11-30", "csv")).toBeNull();
    expect(safeReportFilename("2026-11-01", "hola\r\nX: y", "pdf")).toBeNull();
  });
});
