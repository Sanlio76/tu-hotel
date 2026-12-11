import { NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/session";
import { reportPdfEnabled } from "@/lib/env";
import { isAppError } from "@/lib/errors";
import { validateReportRange } from "@/lib/report-range";
import { fetchReportData, pesos } from "@/lib/reports";
import { safeReportFilename } from "@/lib/report-export";

function toCSV(report: Awaited<ReturnType<typeof fetchReportData>>): string {
  const lines: string[] = [];
  lines.push("Métrica,Valor");
  lines.push(`Ingresos,${report.revenue.revenue_cents}`);
  lines.push(`Cobros,${report.revenue.collected_cents}`);
  lines.push(`Tarifa media,${report.adr}`);
  lines.push("");
  lines.push("Día,Ocupadas,Total,%");
  for (const row of report.occupancy) {
    const pct = row.total > 0 ? `${((row.occupied / row.total) * 100).toFixed(0)}%` : "";
    lines.push(`${row.day},${row.occupied},${row.total},${pct}`);
  }
  lines.push("");
  lines.push("Día,Llegadas,Salidas");
  for (const row of report.arrivals) {
    lines.push(`${row.day},${row.arrivals},${row.departures}`);
  }
  lines.push("");
  lines.push("Indicadores del dueño,Valor");
  lines.push(`Ocupación %,${report.owner.occupancy_pct}`);
  lines.push(`Tarifa promedio por noche ocupada,${report.owner.adr_cents}`);
  lines.push(`Ingreso por habitación disponible,${report.owner.revpar_cents}`);
  lines.push(`Noches vendidas,${report.owner.nights_sold}`);
  lines.push(`Cancelaciones,${report.owner.cancellations}`);
  lines.push(`Estadía promedio (noches),${report.owner.avg_stay_nights}`);
  lines.push(`Reservas vendidas,${report.owner.bookings_count}`);
  lines.push(`Ingreso por reservas prorrateado,${report.owner.revenue_cents}`);
  lines.push("");
  lines.push("Origen,Reservas,Noches,Ingreso");
  for (const row of report.owner.by_origin) {
    lines.push(`${row.origin},${row.bookings},${row.nights},${row.revenue_cents}`);
  }
  lines.push("");
  lines.push("Día,Ocupación %");
  for (const row of report.owner.daily) {
    lines.push(`${row.day},${row.occupancy_pct}`);
  }
  return lines.join("\n");
}

async function toPDF(report: Awaited<ReturnType<typeof fetchReportData>>, title: string): Promise<Buffer> {
  // `pdfkit` intenta leer sus fuentes con `fs` al importarse, y en Cloudflare
  // Workers no existe ese sistema de archivos. El import dinámico hace que solo
  // se cargue cuando el PDF está habilitado; el export CSV nunca lo toca.
  const { default: PDFDocument } = await import("pdfkit");

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).text(title);
    doc.moveDown();
    doc.fontSize(11).text(`Ingresos: ${pesos(report.revenue.revenue_cents)}`);
    doc.text(`Cobros: ${pesos(report.revenue.collected_cents)}`);
    doc.text(`Tarifa media: ${pesos(report.adr)}`);
    doc.moveDown();

    doc.fontSize(13).text("Ocupación por día");
    for (const row of report.occupancy) {
      const pct = row.total > 0 ? `${((row.occupied / row.total) * 100).toFixed(0)}%` : "—";
      doc.fontSize(10).text(`${row.day}  ${row.occupied}/${row.total}  ${pct}`);
    }
    doc.moveDown();

    doc.fontSize(13).text("Llegadas y salidas");
    for (const row of report.arrivals) {
      doc.fontSize(10).text(`${row.day}  llegadas ${row.arrivals} · salidas ${row.departures}`);
    }

    doc.end();
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") ?? "csv";
  const hotelId = searchParams.get("hotelId") ?? "";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";

  if (!hotelId || !from || !to) {
    return NextResponse.json({ error: "Parámetros faltantes." }, { status: 400 });
  }

  const range = validateReportRange(from, to);
  if (!range.ok) {
    return NextResponse.json({ error: range.message }, { status: 400 });
  }

  const extension = format === "pdf" ? "pdf" : "csv";
  const filename = safeReportFilename(from, to, extension);
  if (!filename) {
    return NextResponse.json({ error: "Fechas inválidas." }, { status: 400 });
  }

  try {
    await requirePermission(hotelId, "reports", "export");
  } catch (error) {
    return NextResponse.json(
      { error: isAppError(error) ? error.message : "Sin permiso." },
      { status: isAppError(error) ? error.status : 403 },
    );
  }

  const report = await fetchReportData(hotelId, from, to);
  const title = `Reporte ${from} → ${to}`;

  if (format === "pdf") {
    if (!reportPdfEnabled()) {
      return NextResponse.json(
        {
          error:
            "El PDF no está disponible en este entorno. Descargá el reporte en CSV.",
        },
        { status: 501 },
      );
    }
    const pdf = await toPDF(report, title);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  const csv = toCSV(report);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
