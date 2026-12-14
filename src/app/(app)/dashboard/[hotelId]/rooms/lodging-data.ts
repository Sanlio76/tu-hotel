import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { hotelToday } from "@/lib/hotel-today";
import { asPricingMode, tiersSummary, type ChildAgeBand, type OccupancyTier, type PricingMode } from "@/lib/occupancy";
import { chargedTonight, getWeekendConfig } from "@/lib/room-prices";
import { createClient } from "@/lib/supabase/server";

export { rateLabel } from "./lodging-url";

/**
 * Datos compartidos por las pestañas de «Alojamiento y tarifas»: tipos,
 * tarifas activas y el cálculo de «Hoy cobra…» con la misma regla de precio
 * del servidor (habitación propia → tarifa de la habitación → tarifa del tipo).
 */

export type CategoryRow = {
  id: string;
  name: string;
  code: string;
  base_price_cents: number;
  extra_guest_cents: number;
  default_occupancy: number;
  max_occupancy: number;
  photo_url: string | null;
  status: string;
  rate_id: string | null;
};

export type RateRow = {
  id: string;
  name: string;
  night_cents: number;
  extra_guest_cents: number;
  weekend_night_cents: number | null;
  weekend_extra_guest_cents: number | null;
  is_auto: boolean;
  auto_category_id: string | null;
  pricing_mode: PricingMode;
  /** Tramos por cantidad de personas (Paquete 23); vacío en persona extra. */
  occupancy: OccupancyTier[];
};

export async function loadLodgingBase(hotel: HotelAccess) {
  const supabase = await createClient();
  const [{ data: categoryData }, { data: rateData }, weekend, { data: tierData }, { data: bandData }] = await Promise.all([
    supabase
      .from("room_categories")
      .select(
        "id, name, code, base_price_cents, extra_guest_cents, default_occupancy, max_occupancy, photo_url, status, rate_id",
      )
      .eq("hotel_id", hotel.hotelId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("rates")
      .select(
        "id, name, night_cents, extra_guest_cents, weekend_night_cents, weekend_extra_guest_cents, is_auto, auto_category_id, pricing_mode",
      )
      .eq("hotel_id", hotel.hotelId)
      .is("archived_at", null)
      .order("name", { ascending: true }),
    getWeekendConfig(supabase, hotel.hotelId),
    supabase
      .from("rate_occupancy_prices")
      .select("rate_id, min_guests, max_guests, night_cents, weekend_night_cents")
      .eq("hotel_id", hotel.hotelId)
      .is("archived_at", null)
      .order("min_guests", { ascending: true }),
    supabase
      .from("child_age_bands")
      .select("min_age, max_age, charge, night_cents")
      .eq("hotel_id", hotel.hotelId)
      .is("archived_at", null)
      .order("min_age", { ascending: true }),
  ]);
  const categories = (categoryData ?? []) as CategoryRow[];
  const tiersByRate = new Map<string, OccupancyTier[]>();
  for (const t of (tierData ?? []) as Array<OccupancyTier & { rate_id: string }>) {
    const { rate_id, ...tier } = t;
    tiersByRate.set(rate_id, [...(tiersByRate.get(rate_id) ?? []), tier]);
  }
  const rates = ((rateData ?? []) as Array<Omit<RateRow, "occupancy">>).map((r) => ({
    ...r,
    pricing_mode: asPricingMode(r.pricing_mode),
    occupancy: tiersByRate.get(r.id) ?? [],
  })) as RateRow[];
  const childBands = (bandData ?? []) as ChildAgeBand[];
  const today = hotelToday(hotel.timezone);
  const rateById = new Map(rates.map((r) => [r.id, r]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  /** Precio de esta noche (el de fin de semana si hoy lo es). */
  const tonight = (prices: { night_cents: number; weekend_night_cents?: number | null }) =>
    chargedTonight(prices, weekend.weekendNights, today);

  /** «Hoy cobra $ X por noche (fin de semana)». */
  const tonightText = (prices: { night_cents: number; weekend_night_cents?: number | null }) => {
    const t = tonight(prices);
    return `Hoy cobra ${formatMoney(t.cents)} por noche${t.weekend ? " (fin de semana)" : ""}`;
  };

  const rateOptions = rates.map((r) => ({
    value: r.id,
    label: r.name,
    description:
      r.pricing_mode === "by_occupancy" && r.occupancy.length > 0
        ? tiersSummary(r.occupancy)
        : `${formatMoney(r.night_cents)} por noche`,
    keywords: r.name,
  }));

  return {
    supabase,
    categories,
    rates,
    childBands,
    rateById,
    categoryById,
    rateOptions,
    weekend,
    tonight,
    tonightText,
  };
}


