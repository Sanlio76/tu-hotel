import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { reportPdfEnabled } from "@/lib/env";
import { can } from "@/lib/permissions";
import { validateReportRange } from "@/lib/report-range";
import { fetchReportData, pesos } from "@/lib/reports";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";


function daysAgoFrom(todayStr: string, days: number): string {
  const [y, m, d] = todayStr.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - days);
  const yy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { hotelId } = await params;
  const { from, to } = await searchParams;

  const hotel = await requirePermission(hotelId, "reports", "view");
  const canExport = can(hotel.permissions, "reports", "export");
  const pdfEnabled = reportPdfEnabled();

  const todayStr = hotelToday(hotel.timezone);
  const requestedFrom = from ?? daysAgoFrom(todayStr, 6);
  const requestedTo = to ?? todayStr;
  const range = validateReportRange(requestedFrom, requestedTo);
  const fromDate = range.ok ? requestedFrom : daysAgoFrom(todayStr, 6);
  const toDate = range.ok ? requestedTo : todayStr;
  const rangeError = range.ok
    ? null
    : `${range.message} Mostrando los últimos 7 días.`;

  const report = await fetchReportData(hotelId, fromDate, toDate);

  const avgOccupancy =
    report.occupancy.length > 0
      ? report.occupancy.reduce((sum, d) => sum + (d.total > 0 ? d.occupied / d.total : 0), 0) /
        report.occupancy.length
      : 0;

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumb={
          <>
            <Link href="/dashboard" className="hover:text-stone-900">
              Panel
            </Link>
            {" · "}
            <span className="text-stone-700">{hotel.hotelName}</span>
          </>
        }
        title="Reportes"
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-stone-600">
            Desde
            <input type="date" name="from" defaultValue={fromDate} className="mt-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
          </label>
          <label className="text-xs text-stone-600">
            Hasta
            <input type="date" name="to" defaultValue={toDate} className="mt-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900" />
          </label>
          <button type="submit" className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700">
            Ver
          </button>
        </form>

        {canExport && (
          <div className="flex gap-2">
            <a
              href={`/api/reports/export?format=csv&hotelId=${hotelId}&from=${fromDate}&to=${toDate}`}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
            >
              Descargar CSV
            </a>
            {pdfEnabled && (
              <a
                href={`/api/reports/export?format=pdf&hotelId=${hotelId}&from=${fromDate}&to=${toDate}`}
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
              >
                Descargar PDF
              </a>
            )}
          </div>
        )}
      </div>

      {rangeError && <Alert tone="warning">{rangeError}</Alert>}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Ingresos (reservas)" value={pesos(report.revenue.revenue_cents)} />
        <StatCard label="Cobros" value={pesos(report.revenue.collected_cents)} />
        <StatCard label="Tarifa media" value={pesos(report.adr)} />
        <StatCard
          label="Ocupación promedio"
          value={`${(avgOccupancy * 100).toFixed(0)}%`}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">Ocupación por día</h2>
        {report.occupancy.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Sin datos en el período.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 bg-brand-50 text-left">
                  <th className="px-4 py-2 font-medium text-stone-600">Día</th>
                  <th className="px-4 py-2 font-medium text-stone-600">Ocupadas</th>
                  <th className="px-4 py-2 font-medium text-stone-600">Total</th>
                  <th className="px-4 py-2 font-medium text-stone-600">%</th>
                </tr>
              </thead>
              <tbody>
                {report.occupancy.map((row) => (
                  <tr key={row.day} className="border-b border-stone-100">
                    <td className="px-4 py-2">{row.day}</td>
                    <td className="px-4 py-2">{row.occupied}</td>
                    <td className="px-4 py-2">{row.total}</td>
                    <td className="px-4 py-2">
                      {row.total > 0 ? `${((row.occupied / row.total) * 100).toFixed(0)}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">Llegadas y salidas</h2>
        {report.arrivals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Sin datos en el período.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 bg-brand-50 text-left">
                  <th className="px-4 py-2 font-medium text-stone-600">Día</th>
                  <th className="px-4 py-2 font-medium text-stone-600">Llegadas</th>
                  <th className="px-4 py-2 font-medium text-stone-600">Salidas</th>
                </tr>
              </thead>
              <tbody>
                {report.arrivals.map((row) => (
                  <tr key={row.day} className="border-b border-stone-100">
                    <td className="px-4 py-2">{row.day}</td>
                    <td className="px-4 py-2">{row.arrivals}</td>
                    <td className="px-4 py-2">{row.departures}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
