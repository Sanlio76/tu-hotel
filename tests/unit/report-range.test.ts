import { describe, expect, it } from "vitest";

import { MAX_REPORT_RANGE_DAYS, validateReportRange } from "@/lib/report-range";

describe("validateReportRange", () => {
  it("acepta un rango corto y cuenta los días inclusive", () => {
    expect(validateReportRange("2026-11-01", "2026-11-07")).toEqual({
      ok: true,
      days: 7,
    });
  });

  it("acepta un único día", () => {
    expect(validateReportRange("2026-11-01", "2026-11-01")).toEqual({
      ok: true,
      days: 1,
    });
  });

  it("acepta exactamente el máximo de 366 días", () => {
    expect(validateReportRange("2028-01-01", "2028-12-31")).toEqual({
      ok: true,
      days: MAX_REPORT_RANGE_DAYS,
    });
  });

  it("rechaza un día más que el máximo", () => {
    const result = validateReportRange("2028-01-01", "2029-01-01");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("366");
  });

  it("rechaza fechas invertidas", () => {
    const result = validateReportRange("2026-11-07", "2026-11-01");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("posterior");
  });

  it("rechaza fechas inexistentes o mal formadas", () => {
    expect(validateReportRange("2026-02-31", "2026-03-01").ok).toBe(false);
    expect(validateReportRange("0001-01-01", "9999-12-31").ok).toBe(false);
    expect(validateReportRange("../../etc/passwd", "2026-03-01").ok).toBe(false);
  });
});
