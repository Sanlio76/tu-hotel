import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { hotelDayBounds } from "@/lib/hotel-day-bounds";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { reportPdfEnabled } from "@/lib/env";
import { can } from "@/lib/permissions";
import { validateReportRange } from "@/lib/report-range";
import { fetchReportData, occupancyPct, pesos } from "@/lib/reports";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { createClient } from "@/lib/supabase/server";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs } from "@/components/ui/tabs";

import { bricolage, inter } from "../reception/fonts";
import "./reportes-tokens.css";

const repInputClass =
  "mt-1 block min-h-[var(--rep-control-h,44px)] w-full rounded-[var(--rep-radius-btn,12px)] border border-[var(--rep-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--rep-ink,#1C2624)] outline-none focus:border-[var(--rep-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";

/** «16/12» desde un ISO AAAA-MM-DD, sin pasar por la zona horaria local. */
function fmtDayShort(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}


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
  searchParams: Promise<{ from?: string; to?: string; arqueo?: string; tab?: string; cambiar?: string; vista?: string }>;
}) {
  const { hotelId } = await params;
  const { from, to, arqueo, tab, cambiar, vista } = await searchParams;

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

  // Arqueo diario (M14): cobros del día por método, en la zona del hotel.
  const arqueoDate = /^\d{4}-\d{2}-\d{2}$/.test(arqueo ?? "") ? (arqueo as string) : todayStr;
  const supabaseArqueo = await createClient();
  const { data: arqueoData } = await supabaseArqueo.rpc("cash_close_report", {
    p_hotel_id: hotelId,
    p_date: arqueoDate,
  });
  const arqueoRows = (arqueoData ?? []) as Array<{ method: string; cents: number; movements: number }>;
  const arqueoTotal = arqueoRows.reduce((s, r) => s + Number(r.cents), 0);
  const arqueoMovements = arqueoRows.reduce((s, r) => s + Number(r.movements), 0);

  // Una sola cifra de ocupación (Paquete 20, Fase C): noches vendidas sobre
  // noches disponibles, contando también las estadías ya finalizadas.
  const owner = report.owner;
  const pct = (value: number, digits = 1) => `${Number(value).toFixed(digits).replace(".", ",")}%`;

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
    // Ventana por días del hotel (no UTC): el bucket diario de abajo también
    // usa hotelToday, así el fetch y la clasificación coinciden en los bordes.
    const dayBounds = hotelDayBounds(hotel.timezone, fromDate, toDate);
    const { data: sales } = await supabase
      .from("pos_sales")
      .select(
        "status, payment_method, total_cents, point_id, created_at, pos_sale_items(quantity, unit_price_cents, name)",
      )
      .eq("hotel_id", hotelId)
      .gte("created_at", dayBounds.from.toISOString())
      .lt("created_at", dayBounds.toExclusive.toISOString())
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

  // Pestañas (etapa 18): resumen | caja | ocupación | comercio, por URL y
  // conservando el período efectivo y el día de arqueo.
  const activeTab =
    tab === "caja" ? "caja" : tab === "ocupacion" ? "ocupacion" : tab === "comercio" && commerce ? "comercio" : "resumen";
  const withParams = (extra: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    params.set("from", fromDate);
    params.set("to", toDate);
    if (arqueo) params.set("arqueo", arqueo);
    for (const [key, value] of Object.entries(extra)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    return `/dashboard/${hotelId}/reports?${params.toString()}`;
  };
  const tabHref = (id: string) => withParams({ tab: id === "resumen" ? undefined : id });
  const cambiarHref = (cambiarValue: string) => withParams({ tab: activeTab === "resumen" ? undefined : activeTab, cambiar: cambiarValue });
  const csvHref = `/api/reports/export?format=csv&hotelId=${hotelId}&from=${fromDate}&to=${toDate}`;
  const pdfHref = `/api/reports/export?format=pdf&hotelId=${hotelId}&from=${fromDate}&to=${toDate}`;
  const presetHref = (presetFrom: string, presetTo: string) => {
    const params = new URLSearchParams();
    params.set("from", presetFrom);
    params.set("to", presetTo);
    if (activeTab !== "resumen") params.set("tab", activeTab);
    if (arqueo) params.set("arqueo", arqueo);
    return `/dashboard/${hotelId}/reports?${params.toString()}`;
  };
  const monthStart = `${todayStr.slice(0, 8)}01`;
  const prevMonthDate = new Date(Date.UTC(Number(todayStr.slice(0, 4)), Number(todayStr.slice(5, 7)) - 1, 1));
  const prevMonthFirst = prevMonthDate.toISOString().slice(0, 10);
  const prevMonthLastDate = new Date(Date.UTC(prevMonthDate.getUTCFullYear(), prevMonthDate.getUTCMonth() + 1, 0));
  const prevMonthLast = prevMonthLastDate.toISOString().slice(0, 10);
  const comercioVista = vista === "punto" || vista === "producto" ? vista : "dia";
  const subtitleMobile =
    activeTab === "caja"
      ? "Cobros de un día"
      : activeTab === "ocupacion"
        ? "Día por día"
        : activeTab === "comercio"
          ? "Punto de venta"
          : "Cómo le fue al hotel";
  const subtitleDesktop =
    activeTab === "caja"
      ? "Cobros de un día, por método de pago."
      : "Cómo le fue al hotel en el período. La ocupación cuenta las noches vendidas —también las de estadías ya finalizadas— sobre las habitaciones activas.";

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} reportes-scope -mx-4 -mt-8 space-y-6 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="rep-display text-[26px] leading-none font-extrabold text-[var(--rep-ink,#1C2624)] sm:text-3xl">
            Reportes
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--rep-muted,#5C6663)]">
            <span className="sm:hidden">{subtitleMobile}</span>
            <span className="hidden sm:inline">{subtitleDesktop}</span>
          </p>
        </div>
        {canExport && (
          <div className="hidden gap-2 sm:flex">
            <a
              href={csvHref}
              className="inline-flex min-h-[var(--rep-control-h,44px)] items-center rounded-[var(--rep-radius-btn-lg,16px)] border border-[var(--rep-accent,#134E48)] bg-white px-4 text-sm font-bold text-[var(--rep-accent,#134E48)] shadow-sm transition-colors hover:bg-[var(--rep-accent-soft,#E7EFED)]"
            >
              Descargar CSV
            </a>
            {pdfEnabled && (
              <a
                href={pdfHref}
                className="inline-flex min-h-[var(--rep-control-h,44px)] items-center rounded-[var(--rep-radius-btn-lg,16px)] border border-[var(--rep-accent,#134E48)] bg-white px-4 text-sm font-bold text-[var(--rep-accent,#134E48)] shadow-sm transition-colors hover:bg-[var(--rep-accent-soft,#E7EFED)]"
              >
                Descargar PDF
              </a>
            )}
          </div>
        )}
      </header>

      <Tabs
        activeId={activeTab}
        tabs={[
          { id: "resumen", label: "Resumen", href: tabHref("resumen") },
          { id: "caja", label: "Caja", href: tabHref("caja") },
          { id: "ocupacion", label: "Ocupación", href: tabHref("ocupacion") },
          ...(commerce ? [{ id: "comercio", label: "Comercio", href: tabHref("comercio") }] : []),
        ]}
      />

      {rangeError && <Alert tone="warning">{rangeError}</Alert>}

      {activeTab !== "caja" && (
        <>
          <div className="flex items-center justify-between gap-3 rounded-[var(--rep-radius-card,18px)] border border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] px-4 py-3 shadow-sm sm:hidden">
            <span className="text-sm text-[var(--rep-muted,#5C6663)]">
              Período:{" "}
              <span className="font-bold text-[var(--rep-ink,#1C2624)]">
                {fmtDayShort(fromDate)} al {fmtDayShort(toDate)}
              </span>
            </span>
            <Link href={cambiarHref("periodo")} scroll={false} className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-[var(--rep-accent,#134E48)] underline-offset-2 hover:underline">
              Cambiar
            </Link>
          </div>

          <form method="get" className="hidden flex-wrap items-end gap-3 sm:flex">
            <input type="hidden" name="tab" value={activeTab === "resumen" ? "" : activeTab} />
            {arqueo && <input type="hidden" name="arqueo" value={arqueo} />}
            <label className="text-xs font-bold text-[var(--rep-ink,#1C2624)]">
              Desde
              <input type="date" name="from" defaultValue={fromDate} className={repInputClass} />
            </label>
            <label className="text-xs font-bold text-[var(--rep-ink,#1C2624)]">
              Hasta
              <input type="date" name="to" defaultValue={toDate} className={repInputClass} />
            </label>
            <button type="submit" className="min-h-[var(--rep-control-h,44px)] rounded-[var(--rep-radius-btn,12px)] bg-[var(--rep-accent,#134E48)] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-brand-700">
              Ver
            </button>
          </form>
        </>
      )}

      {activeTab === "resumen" && (
        <>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Ocupación"
          value={pct(occupancyPct(owner.daily))}
          hint={`Año anterior: ${pct(owner.previous.occupancy_pct)}`}
        />
        <StatCard label="Ingresos (reservas)" value={pesos(report.revenue.revenue_cents)} />
        <StatCard label="Cobros" value={pesos(report.revenue.collected_cents)} />
        <StatCard
          label="Tarifa promedio por noche ocupada"
          value={pesos(Math.round(Number(owner.adr_cents)))}
          hint={`Año anterior: ${pesos(Math.round(Number(owner.previous.adr_cents)))}`}
        />
      </section>

        </>
      )}

      {activeTab === "caja" && (
      <section className="space-y-4 rounded-[var(--rep-radius-card,18px)] border border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="rep-display text-xl font-extrabold text-[var(--rep-ink,#1C2624)]">Arqueo diario</h2>
          <form method="get" className="flex items-end gap-2">
            <input type="hidden" name="tab" value="caja" />
            <input type="hidden" name="from" value={fromDate} />
            <input type="hidden" name="to" value={toDate} />
            <label className="text-xs text-stone-600">
              Día
              <input
                type="date"
                name="arqueo"
                defaultValue={arqueoDate}
                className="mt-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
            >
              Ver arqueo
            </button>
          </form>
        </div>
        <p className="text-xs text-[var(--rep-muted,#5C6663)]">
          Cobros del día por método (zona horaria del hotel): pagos de reservas netos de anulaciones
          del día y ventas POS cobradas en el mostrador. Las anulaciones restan el día en que se hacen.
        </p>
        {arqueoRows.length === 0 ? (
          <p className="rounded-[var(--rep-radius-card,18px)] border border-dashed border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] p-6 text-sm text-[var(--rep-muted,#5C6663)]">
            Sin cobros registrados este día.
          </p>
        ) : (
          <>
            <div className="rounded-[var(--rep-radius-card,18px)] border border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] p-5 shadow-sm sm:hidden">
              <p className="text-xs font-bold tracking-wider text-[var(--rep-muted,#5C6663)] uppercase">
                Total del día
              </p>
              <p className="rep-display mt-1 text-3xl font-extrabold tabular-nums text-[var(--rep-accent,#134E48)]">
                {pesos(arqueoTotal)}
              </p>
              <p className="mt-0.5 text-sm text-[var(--rep-muted,#5C6663)]">
                {arqueoMovements} {arqueoMovements === 1 ? "movimiento" : "movimientos"}
              </p>
            </div>

            <ul className="divide-y divide-[var(--rep-line,#E4E4DF)] overflow-hidden rounded-[var(--rep-radius-card,18px)] border border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] text-sm shadow-sm sm:hidden">
              {arqueoRows.map((r) => (
                <li key={r.method} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span>
                    <span className="block font-bold text-[var(--rep-ink,#1C2624)]">
                      {paymentMethodLabel(r.method)}
                    </span>
                    <span className="block text-[13px] text-[var(--rep-muted,#5C6663)]">
                      {r.movements} {r.movements === 1 ? "movimiento" : "movimientos"}
                    </span>
                  </span>
                  <span className="font-bold tabular-nums">{pesos(Number(r.cents))}</span>
                </li>
              ))}
            </ul>

            <div className="hidden sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500">
                    <th className="py-1.5 pr-3 font-medium">Método</th>
                    <th className="py-1.5 pr-3 font-medium">Movimientos</th>
                    <th className="py-1.5 text-right font-medium">Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {arqueoRows.map((r) => (
                    <tr key={r.method} className="border-b border-stone-100">
                      <td className="py-1.5 pr-3">{paymentMethodLabel(r.method)}</td>
                      <td className="py-1.5 pr-3">{r.movements}</td>
                      <td className="py-1.5 text-right">{pesos(Number(r.cents))}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-2 pr-3">Total del día</td>
                    <td className="py-2 pr-3">{arqueoMovements}</td>
                    <td className="py-2 text-right">{pesos(arqueoTotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
      )}

      {activeTab === "resumen" && (
      <section className="space-y-4">
        <h2 className="font-brand text-lg font-semibold text-[#1C2624]">Más indicadores</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Ingreso por habitación disponible"
            value={pesos(Math.round(Number(owner.revpar_cents)))}
            hint={`Año anterior: ${pesos(Math.round(Number(owner.previous.revpar_cents)))}`}
          />
          <StatCard
            label="Noches vendidas"
            value={String(owner.nights_sold)}
            hint={`Año anterior: ${owner.previous.nights_sold}`}
          />
          <StatCard
            label="Estadía promedio"
            value={`${Number(owner.avg_stay_nights).toFixed(1)} noches`}
          />
          <StatCard
            label="Cancelaciones"
            value={String(owner.cancellations)}
            hint={`Año anterior: ${owner.previous.cancellations}`}
          />
        </div>

        {report.owner.daily.length > 0 && (
          <div className="rounded-[var(--rep-radius-card,18px)] border border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] p-4 shadow-sm">
            <h3 className="rep-display text-base font-extrabold text-[var(--rep-ink,#1C2624)]">
              Ocupación diaria (%)
            </h3>
            <svg
              viewBox="0 0 600 170"
              className="mt-2 h-44 w-full"
              role="img"
              aria-label="Línea de ocupación diaria"
            >
              {[20, 75, 130].map((y) => (
                <line key={y} x1="44" x2="592" y1={y} y2={y} stroke="#E4E4DF" strokeWidth="1" />
              ))}
              <text x="0" y="24" fontSize="11" fill="#5C6663">100%</text>
              <text x="8" y="79" fontSize="11" fill="#5C6663">50%</text>
              <text x="14" y="134" fontSize="11" fill="#5C6663">0%</text>
              <polyline
                fill="none"
                stroke="#134e48"
                strokeWidth="2.5"
                points={report.owner.daily
                  .map((d, i) => {
                    const x =
                      report.owner.daily.length === 1
                        ? 300
                        : 44 + (i * 548) / (report.owner.daily.length - 1);
                    const y = 130 - (Number(d.occupancy_pct) / 100) * 110;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ")}
              />
              {report.owner.daily.map((d, i) => {
                const x =
                  report.owner.daily.length === 1
                    ? 300
                    : 44 + (i * 548) / (report.owner.daily.length - 1);
                const y = 130 - (Number(d.occupancy_pct) / 100) * 110;
                const n = report.owner.daily.length;
                const showLabel = n <= 14 || i === 0 || i === n - 1 || i === Math.floor(n / 2);
                return (
                  <g key={d.day}>
                    <circle cx={x} cy={y} r="3.5" fill="#134e48" />
                    {showLabel && (
                      <text x={x} y="158" fontSize="11" fill="#5C6663" textAnchor="middle">
                        {d.day.slice(8, 10)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {report.owner.by_origin.length > 0 && (
          <div className="rounded-[var(--rep-radius-card,18px)] border border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] p-4 shadow-sm">
            <h3 className="rep-display text-base font-extrabold text-[var(--rep-ink,#1C2624)]">Reservas por origen</h3>
            <ul className="mt-3 space-y-3 text-sm">
              {report.owner.by_origin.map((row) => {
                const maxRevenue = Math.max(
                  1,
                  ...report.owner.by_origin.map((o) => Number(o.revenue_cents)),
                );
                return (
                  <li key={row.origin}>
                    <div className="flex items-start justify-between gap-3">
                      <span>
                        <span className="block font-bold text-[var(--rep-ink,#1C2624)]">{row.origin}</span>
                        <span className="block text-[13px] text-[var(--rep-muted,#5C6663)]">
                          {row.bookings} reservas · {row.nights} noches
                        </span>
                      </span>
                      <span className="shrink-0 font-extrabold tabular-nums">
                        {pesos(Math.round(Number(row.revenue_cents)))}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 rounded-full bg-[var(--rep-accent-soft,#E7EFED)]">
                      <div
                        className="h-2.5 rounded-full bg-[var(--rep-accent,#134E48)]"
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
      )}

      {activeTab === "ocupacion" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className="space-y-3">
        <h2 className="rep-display text-xl font-extrabold text-[var(--rep-ink,#1C2624)]">Ocupación por día</h2>
        {owner.daily.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Sin datos en el período.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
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
                {owner.daily.map((row) => (
                  <tr key={row.day} className="border-b border-stone-100">
                    <td className="px-4 py-2 font-semibold">{fmtDayShort(row.day)}</td>
                    <td className="px-4 py-2">{row.occupied}</td>
                    <td className="px-4 py-2">{row.total}</td>
                    <td className="px-4 py-2">
                      {row.total > 0 ? pct(row.occupancy_pct, 0) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="rep-display text-xl font-extrabold text-[var(--rep-ink,#1C2624)]">Llegadas y salidas</h2>
        {report.arrivals.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Sin datos en el período.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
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
                    <td className="px-4 py-2 font-semibold">{fmtDayShort(row.day)}</td>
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
      )}

      {activeTab === "comercio" && commerce && (
        <section className="space-y-4">
          <h2 className="rep-display text-xl font-extrabold text-[var(--rep-ink,#1C2624)]">
            Comercio (punto de venta)
          </h2>

          <nav aria-label="Vista de comercio" className="flex rounded-full bg-stone-100 p-1 sm:hidden">
            {([
              { id: "dia", label: "Por día" },
              { id: "punto", label: "Por punto" },
              { id: "producto", label: "Por producto" },
            ] as const).map((v) => (
              <Link
                key={v.id}
                href={withParams({ tab: "comercio", vista: v.id === "dia" ? undefined : v.id })}
                scroll={false}
                aria-current={comercioVista === v.id ? "true" : undefined}
                className={`inline-flex min-h-11 flex-1 items-center justify-center rounded-full px-3 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                  comercioVista === v.id
                    ? "bg-[var(--rep-accent,#134E48)] text-white shadow-sm"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                {v.label}
              </Link>
            ))}
          </nav>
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

          <div className="grid gap-6 lg:grid-cols-3">
          {[
            {
              id: "dia",
              title: "Ventas por día",
              rows: commerce.byDay.map((r) => ({
                label: r.day,
                detail: `${r.count} ventas`,
                total: r.totalCents,
              })),
            },
            {
              id: "punto",
              title: "Ventas por punto de venta",
              rows: commerce.byPoint.map((r) => ({
                label: r.name,
                detail: `${r.count} ventas`,
                total: r.totalCents,
              })),
            },
            {
              id: "producto",
              title: "Ventas por producto",
              rows: commerce.byProduct.map((r) => ({
                label: r.name,
                detail: `${r.quantity} unidades`,
                total: r.totalCents,
              })),
            },
          ].map((block) => (
            <div key={block.title} className={`space-y-2 ${comercioVista === block.id ? "" : "hidden"} sm:block`}>
              <h3 className="rep-display text-base font-extrabold text-[var(--rep-ink,#1C2624)]">{block.title}</h3>
              {block.rows.length === 0 ? (
                <p className="text-sm text-[var(--rep-muted,#5C6663)]">Sin ventas en el período.</p>
              ) : (
                <ul className="divide-y divide-[var(--rep-line,#E4E4DF)] overflow-hidden rounded-[var(--rep-radius-card,18px)] border border-[var(--rep-line,#E4E4DF)] bg-[var(--rep-surface,#FFFFFF)] text-sm shadow-sm">
                  {block.rows.map((r) => (
                    <li
                      key={r.label}
                      className="flex items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <span>
                        <span className="block font-bold text-[var(--rep-ink,#1C2624)]">{r.label}</span>
                        <span className="block text-[13px] text-[var(--rep-muted,#5C6663)]">{r.detail}</span>
                      </span>
                      <span className="shrink-0 font-extrabold tabular-nums">{pesos(r.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          </div>
        </section>
      )}

      {cambiar === "periodo" && (
        <SidePanel
          title="Período"
          closeHref={tabHref(activeTab)}
          submit={{ form: "report-period", label: "Ver" }}
        >
          <form id="report-period" method="get" action={`/dashboard/${hotelId}/reports`} className="space-y-4">
            <input type="hidden" name="tab" value={activeTab === "resumen" ? "" : activeTab} />
            {arqueo && <input type="hidden" name="arqueo" value={arqueo} />}
            <PanelGroup title="Fechas">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Desde">
                  <input type="date" name="from" defaultValue={fromDate} className={repInputClass} />
                </Field>
                <Field label="Hasta">
                  <input type="date" name="to" defaultValue={toDate} className={repInputClass} />
                </Field>
              </div>
              <nav aria-label="Períodos rápidos" className="flex flex-wrap gap-2">
                {[
                  { label: "Últimos 7 días", href: presetHref(daysAgoFrom(todayStr, 6), todayStr) },
                  { label: "Este mes", href: presetHref(monthStart, todayStr) },
                  { label: "Mes pasado", href: presetHref(prevMonthFirst, prevMonthLast) },
                ].map((p) => (
                  <Link
                    key={p.label}
                    href={p.href}
                    className="inline-flex min-h-[var(--rep-control-h,44px)] items-center rounded-full border border-[var(--rep-line,#E4E4DF)] bg-white px-4 text-sm font-bold text-[var(--rep-ink,#1C2624)] outline-none transition-colors hover:bg-[var(--rep-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  >
                    {p.label}
                  </Link>
                ))}
              </nav>
              <p className="text-xs text-[var(--rep-muted,#5C6663)]">Máximo 366 días.</p>
            </PanelGroup>
          </form>
        </SidePanel>
      )}

      {cambiar === "descargar" && canExport && (
        <SidePanel title="Descargar" subtitle={`Del ${fmtDayShort(fromDate)} al ${fmtDayShort(toDate)}`} closeHref={tabHref(activeTab)}>
          <div className="space-y-3">
            <a
              href={csvHref}
              className="flex min-h-[var(--rep-primary-h,56px)] w-full items-center justify-center rounded-[var(--rep-radius-btn-lg,16px)] bg-[var(--rep-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              Descargar CSV
            </a>
            {pdfEnabled && (
              <a
                href={pdfHref}
                className="flex min-h-[var(--rep-primary-h,56px)] w-full items-center justify-center rounded-[var(--rep-radius-btn-lg,16px)] border border-[var(--rep-accent,#134E48)] bg-white px-4 text-base font-bold text-[var(--rep-accent,#134E48)] shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                Descargar PDF
              </a>
            )}
            <p className="text-xs text-[var(--rep-muted,#5C6663)]">El PDF aparece solo si está habilitado.</p>
          </div>
        </SidePanel>
      )}

      {canExport && !cambiar && (
        <ActionBar className="sm:hidden">
          <Link
            href={cambiarHref("descargar")}
            scroll={false}
            className="flex min-h-[var(--rep-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--rep-radius-btn-lg,16px)] bg-[var(--rep-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            Descargar
          </Link>
        </ActionBar>
      )}
    </div>
  );
}
