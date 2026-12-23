import { occupancyPct, type ReportData } from "@/lib/reports";

/**
 * Importe en pesos para el CSV: decimal plano con punto y 2 decimales, sin
 * `$` ni separador de miles (la pantalla usa `pesos()`/`formatMoney`, que
 * rompe las columnas de un CSV por comas). Los RPC devuelven los centavos
 * como número o texto; `Number()` cubre ambos.
 */
export function montoPesosCsv(cents: number | string): string {
  return (Number(cents) / 100).toFixed(2);
}

/** CSV global del reporte (mismas secciones, filas y orden de siempre; solo cambian los importes, ahora en pesos). */
export function toReportCSV(report: ReportData): string {
  const lines: string[] = [];
  lines.push("Métrica,Valor");
  lines.push(`Ingresos,${montoPesosCsv(report.revenue.revenue_cents)}`);
  lines.push(`Cobros,${montoPesosCsv(report.revenue.collected_cents)}`);
  lines.push("");
  lines.push("Día,Ocupadas,Total,%");
  for (const row of report.owner.daily) {
    lines.push(`${row.day},${row.occupied},${row.total},${Number(row.occupancy_pct).toFixed(0)}%`);
  }
  lines.push("");
  lines.push("Día,Llegadas,Salidas");
  for (const row of report.arrivals) {
    lines.push(`${row.day},${row.arrivals},${row.departures}`);
  }
  lines.push("");
  lines.push("Indicadores del dueño,Valor");
  lines.push(`Ocupación %,${occupancyPct(report.owner.daily)}`);
  lines.push(`Tarifa promedio por noche ocupada,${montoPesosCsv(report.owner.adr_cents)}`);
  lines.push(`Ingreso por habitación disponible,${montoPesosCsv(report.owner.revpar_cents)}`);
  lines.push(`Noches vendidas,${report.owner.nights_sold}`);
  lines.push(`Cancelaciones,${report.owner.cancellations}`);
  lines.push(`Estadía promedio (noches),${report.owner.avg_stay_nights}`);
  lines.push(`Reservas vendidas,${report.owner.bookings_count}`);
  lines.push(`Ingreso por reservas prorrateado,${montoPesosCsv(report.owner.revenue_cents)}`);
  lines.push("");
  lines.push("Origen,Reservas,Noches,Ingreso");
  for (const row of report.owner.by_origin) {
    lines.push(`${row.origin},${row.bookings},${row.nights},${montoPesosCsv(row.revenue_cents)}`);
  }
  return lines.join("\n");
}
