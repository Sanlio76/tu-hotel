import { AppError } from "@/lib/errors";
import { validateReportRange } from "@/lib/report-range";
import { createClient } from "@/lib/supabase/server";

export type ReportData = {
  occupancy: { day: string; occupied: number; total: number }[];
  revenue: { revenue_cents: number; collected_cents: number };
  arrivals: { day: string; arrivals: number; departures: number }[];
  adr: number;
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

  const [occ, rev, arr, adr] = await Promise.all([
    supabase.rpc("occupancy_report", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("revenue_report", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("arrivals_departures", { p_hotel_id: hotelId, p_from: from, p_to: to }),
    supabase.rpc("adr_report", { p_hotel_id: hotelId, p_from: from, p_to: to }),
  ]);

  return {
    occupancy: (occ.data ?? []) as ReportData["occupancy"],
    revenue: (rev.data?.[0] ?? { revenue_cents: 0, collected_cents: 0 }) as ReportData["revenue"],
    arrivals: (arr.data ?? []) as ReportData["arrivals"],
    adr: Number(adr.data ?? 0),
  };
}

export function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}
