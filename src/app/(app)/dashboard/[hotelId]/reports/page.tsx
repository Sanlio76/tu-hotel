import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { reportPdfEnabled } from "@/lib/env";
import { can } from "@/lib/permissions";
import { validateReportRange } from "@/lib/report-range";
import { fetchReportData, pesos } from "@/lib/reports";

export const instant = false;

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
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

  const requestedFrom = from ?? daysAgoISO(6);
  const requestedTo = to ?? todayISO();
  const range = validateReportRange(requestedFrom, requestedTo);
  const fromDate = range.ok ? requestedFrom : daysAgoISO(6);
  const toDate = range.ok ? requestedTo : todayISO();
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
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Reportes</h1>
      </header>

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

      {rangeError && (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          {rangeError}
        </p>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <p className="text-xs uppercase text-stone-500">Ingresos (reservas)</p>
          <p className="mt-1 text-lg font-semibold">{pesos(report.revenue.revenue_cents)}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <p className="text-xs uppercase text-stone-500">Cobros</p>
          <p className="mt-1 text-lg font-semibold">{pesos(report.revenue.collected_cents)}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <p className="text-xs uppercase text-stone-500">Tarifa media</p>
          <p className="mt-1 text-lg font-semibold">{pesos(report.adr)}</p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <p className="text-xs uppercase text-stone-500">Ocupación promedio</p>
          <p className="mt-1 text-lg font-semibold">{(avgOccupancy * 100).toFixed(0)}%</p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase text-stone-500">Ocupación por día</h2>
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
        <h2 className="text-sm font-semibold uppercase text-stone-500">Llegadas y salidas</h2>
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
