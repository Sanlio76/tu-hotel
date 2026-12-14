import { AppError } from "@/lib/errors";
import { formatMoney } from "@/lib/format";
import { validateReportRange } from "@/lib/report-range";
import { createClient } from "@/lib/supabase/server";

export type OwnerMetrics = {
  days: number;
  rooms: number;
  available_room_nights: number;
  revenue_cents: number;
  nights_sold: number;
  bookings_count: number;
  occupancy_pct: number;
  adr_cents: number;
  revpar_cents: number;
  cancellations: number;
  avg_stay_nights: number;
  by_origin: Array<{
    origin: string;
    bookings: number;
    nights: number;
    revenue_cents: number;
  }>;
  daily: Array<{ day: string; occupied: number; total: number; occupancy_pct: number }>;
  previous: {
    revenue_cents: number;
    nights_sold: number;
    bookings_count: number;
    occupancy_pct: number;
    adr_cents: number;
    revpar_cents: number;
    cancellations: number;
    avg_stay_nights: number;
  };
};

/**
 * Datos de Reportes. Ocupación y tarifa salen solo de `owner_metrics`
 * (Paquete 20, Fase C): cuenta todas las noches vendidas, también las de
 * estadías ya finalizadas. `occupancy_report` y `adr_report` siguen en la base
 * pero la pantalla y la exportación ya no los usan, porque no contaban las
 * estadías finalizadas y daban otra cifra.
 */
export type ReportData = {
  revenue: { revenue_cents: number; collected_cents: number };
  arrivals: { day: string; arrivals: number; departures: number }[];
  owner: OwnerMetrics;
};

export async function fetchReportData(
  hotelId: string,
  from: string,
  to: string,
): Promise<ReportData> {
  const range = validateReportRange(from, to);
  if (!range.ok) {
    throw new AppError("BAD_REQUEST", range.message);
  }

  const supabase = await createClient();

  const [rev, arr, owner] = await Promise.all([
    supabase.rpc("revenue_report", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("arrivals_departures", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("owner_metrics", { p_hotel_id: hotelId, p_from: from, p_to: to }),
  ]);

  if (owner.error) {
    throw new AppError("CONFIG", owner.error.message);
  }

  return {
    revenue: (rev.data?.[0] ?? { revenue_cents: 0, collected_cents: 0 }) as ReportData["revenue"],
    arrivals: (arr.data ?? []) as ReportData["arrivals"],
    owner: (owner.data ?? {}) as OwnerMetrics,
  };
}

/**
 * La cifra única de ocupación del período (Paquete 20, Fase C): habitaciones
 * ocupadas por noche sobre habitaciones activas, sumando los días. Sale de la
 * misma cuenta que la tabla y el gráfico por día (cada habitación cuenta una
 * vez por noche), así que nunca pasa de 100 % aunque haya estadías superpuestas
 * ya liberadas. `owner.occupancy_pct` suma noches por línea de reserva y puede
 * contar dos veces la misma habitación y noche.
 */
export function occupancyPct(daily: ReadonlyArray<{ occupied: number; total: number }>): number {
  let occupied = 0;
  let total = 0;
  for (const day of daily) {
    occupied += Number(day.occupied);
    total += Number(day.total);
  }
  return total > 0 ? Math.round((occupied * 10000) / total) / 100 : 0;
}

export function pesos(cents: number): string {
  return formatMoney(cents);
}
