import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { reportPdfEnabled } from "@/lib/env";
import { can } from "@/lib/permissions";
import { validateReportRange } from "@/lib/report-range";
import { fetchReportData, pesos } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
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

  // Comercio (solo con permiso y módulo activo): agregados del período.
  const canViewPos =
    can(hotel.permissions, "pos", "view") &&
    isModuleEnabled(hotel, "comercio");
  type PosAgg = {
    byDay: Array<{ day: string; totalCents: number; count: number }>;
    byPoint: Array<{ name: string; totalCents: number; count: number }>;
    byProduct: Array<{ name: string; quantity: number; totalCents: number }>;
    paidNowCents: number;
    chargedRoomCents: number;
  };
  let commerce: PosAgg | null = null;
  if (canViewPos) {
    const supabase = await createClient();
    const toExclusive = new Date(`${toDate}T00:00:00Z`);
    toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
    const { data: sales } = await supabase
      .from("pos_sales")
      .select(
        "status, payment_method, total_cents, point_id, created_at, pos_sale_items(quantity, unit_price_cents, name)",
      )
      .eq("hotel_id", hotelId)
      .gte("created_at", `${fromDate}T00:00:00Z`)
      .lt("created_at", toExclusive.toISOString())
      .order("created_at", { ascending: true });
    const { data: points } = await supabase
      .from("pos_points")
      .select("id, name")
      .eq("hotel_id", hotelId);
    const pointName = new Map(
      ((points ?? []) as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]),
    );

    type SaleRow = {
      status: string;
      total_cents: number;
      point_id: string;
      created_at: string;
      pos_sale_items: Array<{
        quantity: number;
        unit_price_cents: number;
        name: string;
      }>;
    };
    const saleRows = (sales ?? []) as unknown as SaleRow[];
    const dayMap = new Map<string, { totalCents: number; count: number }>();
    const pointMap = new Map<string, { totalCents: number; count: number }>();
    const productMap = new Map<
      string,
      { quantity: number; totalCents: number }
    >();
    let paidNowCents = 0;
    let chargedRoomCents = 0;
    for (const s of saleRows) {
      if (s.status === "voided") continue;
      const day = hotelToday(hotel.timezone, new Date(s.created_at));
      const d = dayMap.get(day) ?? { totalCents: 0, count: 0 };
      d.totalCents += s.total_cents;
      d.count += 1;
      dayMap.set(day, d);
      const pname = pointName.get(s.point_id) ?? "—";
      const pt = pointMap.get(pname) ?? { totalCents: 0, count: 0 };
      pt.totalCents += s.total_cents;
      pt.count += 1;
      pointMap.set(pname, pt);
      if (s.status === "paid") paidNowCents += s.total_cents;
      if (s.status === "charged") chargedRoomCents += s.total_cents;
      for (const item of s.pos_sale_items ?? []) {
        const cur = productMap.get(item.name) ?? { quantity: 0, totalCents: 0 };
        cur.quantity += item.quantity;
        cur.totalCents += item.quantity * item.unit_price_cents;
        productMap.set(item.name, cur);
      }
    }
    commerce = {
      byDay: Array.from(dayMap.entries())
        .map(([day, v]) => ({ day, ...v }))
        .sort((a, b) => a.day.localeCompare(b.day)),
      byPoint: Array.from(pointMap.entries())
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.totalCents - a.totalCents),
      byProduct: Array.from(productMap.entries())
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.totalCents - a.totalCents),
      paidNowCents,
      chargedRoomCents,
    };
  }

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

      <section className="space-y-4">
        <h2 className="text-base font-semibold text-stone-900">Indicadores del dueño</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="Ocupación"
            value={`${Number(report.owner.occupancy_pct).toFixed(1)}%`}
            hint={`Mismo período año anterior: ${Number(report.owner.previous.occupancy_pct).toFixed(1)}%`}
          />
          <StatCard
            label="Tarifa promedio por noche ocupada"
            value={pesos(Math.round(Number(report.owner.adr_cents)))}
            hint={`Año anterior: ${pesos(Math.round(Number(report.owner.previous.adr_cents)))}`}
          />
          <StatCard
            label="Ingreso por habitación disponible"
            value={pesos(Math.round(Number(report.owner.revpar_cents)))}
            hint={`Año anterior: ${pesos(Math.round(Number(report.owner.previous.revpar_cents)))}`}
          />
          <StatCard
            label="Noches vendidas"
            value={String(report.owner.nights_sold)}
            hint={`Año anterior: ${report.owner.previous.nights_sold}`}
          />
          <StatCard
            label="Estadía promedio"
            value={`${Number(report.owner.avg_stay_nights).toFixed(1)} noches`}
          />
          <StatCard
            label="Cancelaciones"
            value={String(report.owner.cancellations)}
            hint={`Año anterior: ${report.owner.previous.cancellations}`}
          />
        </div>

        {report.owner.daily.length > 0 && (
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-stone-800">
              Ocupación diaria (%)
            </h3>
            <svg
              viewBox="0 0 600 140"
              preserveAspectRatio="none"
              className="mt-2 h-36 w-full"
              role="img"
              aria-label="Línea de ocupación diaria"
            >
              <polyline
                fill="none"
                stroke="#134e48"
                strokeWidth="2.5"
                points={report.owner.daily
                  .map((d, i) => {
                    const x =
                      report.owner.daily.length === 1
                        ? 300
                        : (i * 600) / (report.owner.daily.length - 1);
                    const y = 132 - (Number(d.occupancy_pct) / 100) * 124;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ")}
              />
            </svg>
            <div className="flex justify-between text-xs text-stone-500">
              <span>{report.owner.daily[0]?.day}</span>
              <span>{report.owner.daily[report.owner.daily.length - 1]?.day}</span>
            </div>
          </div>
        )}

        {report.owner.by_origin.length > 0 && (
          <div className="rounded-xl border border-stone-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-stone-800">Reservas por origen</h3>
            <ul className="mt-3 space-y-2 text-sm">
              {report.owner.by_origin.map((row) => {
                const maxRevenue = Math.max(
                  1,
                  ...report.owner.by_origin.map((o) => Number(o.revenue_cents)),
                );
                return (
                  <li key={row.origin}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">
                        {row.origin}{" "}
                        <span className="font-normal text-stone-500">
                          · {row.bookings} reservas · {row.nights} noches
                        </span>
                      </span>
                      <span>{pesos(Math.round(Number(row.revenue_cents)))}</span>
                    </div>
                    <div className="mt-1 h-2.5 rounded-full bg-stone-100">
                      <div
                        className="h-2.5 rounded-full bg-brand-700"
                        style={{
                          width: `${Math.max(2, (Number(row.revenue_cents) / maxRevenue) * 100)}%`,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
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

      {commerce && (
        <section className="space-y-4">
          <h2 className="text-base font-semibold text-stone-900">
            Comercio (punto de venta)
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <StatCard
              label="Cobrado en el momento"
              value={pesos(commerce.paidNowCents)}
            />
            <StatCard
              label="Cargado a habitaciones"
              value={pesos(commerce.chargedRoomCents)}
            />
          </div>

          {[
            {
              title: "Ventas por día",
              rows: commerce.byDay.map((r) => ({
                label: r.day,
                detail: `${r.count} ventas`,
                total: r.totalCents,
              })),
            },
            {
              title: "Ventas por punto de venta",
              rows: commerce.byPoint.map((r) => ({
                label: r.name,
                detail: `${r.count} ventas`,
                total: r.totalCents,
              })),
            },
            {
              title: "Ventas por producto",
              rows: commerce.byProduct.map((r) => ({
                label: r.name,
                detail: `${r.quantity} unidades`,
                total: r.totalCents,
              })),
            },
          ].map((block) => (
            <div key={block.title} className="space-y-2">
              <h3 className="text-sm font-semibold text-stone-800">{block.title}</h3>
              {block.rows.length === 0 ? (
                <p className="text-sm text-stone-500">Sin ventas en el período.</p>
              ) : (
                <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white text-sm">
                  {block.rows.map((r) => (
                    <li
                      key={r.label}
                      className="flex items-center justify-between px-4 py-2"
                    >
                      <span>
                        <span className="font-medium">{r.label}</span>{" "}
                        <span className="text-stone-500">· {r.detail}</span>
                      </span>
                      <span>{pesos(r.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
