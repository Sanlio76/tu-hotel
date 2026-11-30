import { isValidReportDate } from "@/lib/report-export";

/** Tope compartido por pantalla, API y RPC: 366 días inclusive. */
export const MAX_REPORT_RANGE_DAYS = 366;

export type ReportRangeCheck =
  | { ok: true; days: number }
  | { ok: false; message: string };

/**
 * Valida un rango ISO (`YYYY-MM-DD`) y que no supere el máximo.
 * La misma regla vive en `public.assert_report_range` (migración 0038).
 */
export function validateReportRange(
  from: string,
  to: string,
): ReportRangeCheck {
  if (!isValidReportDate(from) || !isValidReportDate(to)) {
    return {
      ok: false,
      message: "Usá fechas válidas en formato AAAA-MM-DD.",
    };
  }

  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    return { ok: false, message: "Usá fechas válidas en formato AAAA-MM-DD." };
  }

  if (fromMs > toMs) {
    return {
      ok: false,
      message: "La fecha desde no puede ser posterior a la fecha hasta.",
    };
  }

  const days = Math.round((toMs - fromMs) / 86_400_000) + 1;
  if (days > MAX_REPORT_RANGE_DAYS) {
    return {
      ok: false,
      message: `El rango máximo es de ${MAX_REPORT_RANGE_DAYS} días.`,
    };
  }

  return { ok: true, days };
}
