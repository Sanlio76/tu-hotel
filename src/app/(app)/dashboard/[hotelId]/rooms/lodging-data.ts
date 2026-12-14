import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { hotelToday } from "@/lib/hotel-today";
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
};

export async function loadLodgingBase(hotel: HotelAccess) {
  const supabase = await createClient();
  const [{ data: categoryData }, { data: rateData }, weekend] = await Promise.all([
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
        "id, name, night_cents, extra_guest_cents, weekend_night_cents, weekend_extra_guest_cents, is_auto, auto_category_id",
      )
      .eq("hotel_id", hotel.hotelId)
      .is("archived_at", null)
      .order("name", { ascending: true }),
    getWeekendConfig(supabase, hotel.hotelId),
  ]);
  const categories = (categoryData ?? []) as CategoryRow[];
  const rates = (rateData ?? []) as RateRow[];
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
    description: `${formatMoney(r.night_cents)} por noche`,
    keywords: r.name,
  }));

  return {
    supabase,
    categories,
    rates,
    rateById,
    categoryById,
    rateOptions,
    weekend,
    tonight,
    tonightText,
  };
}


