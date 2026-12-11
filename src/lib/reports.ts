import { AppError } from "@/lib/errors";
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

export type ReportData = {
  occupancy: { day: string; occupied: number; total: number }[];
  revenue: { revenue_cents: number; collected_cents: number };
  arrivals: { day: string; arrivals: number; departures: number }[];
  adr: number;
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

  const [occ, rev, arr, adr, owner] = await Promise.all([
    supabase.rpc("occupancy_report", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("revenue_report", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("arrivals_departures", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("adr_report", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("owner_metrics", { p_hotel_id: hotelId, p_from: from, p_to: to }),
  ]);

  if (owner.error) {
    throw new AppError("CONFIG", owner.error.message);
  }

  return {
    occupancy: (occ.data ?? []) as ReportData["occupancy"],
    revenue: (rev.data?.[0] ?? { revenue_cents: 0, collected_cents: 0 }) as ReportData["revenue"],
    arrivals: (arr.data ?? []) as ReportData["arrivals"],
    adr: Number(adr.data ?? 0),
    owner: (owner.data ?? {}) as OwnerMetrics,
  };
}

export function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}
