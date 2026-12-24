import type { SupabaseClient } from "@supabase/supabase-js";

import type { OccupancyTier, PricingMode } from "@/lib/occupancy";
import {
  DEFAULT_WEEKEND_NIGHTS,
  asMixedStayRule,
  isoWeekday,
  type WeekendConfig,
} from "@/lib/stay-price";

/**
 * Precio efectivo de cada habitación, calculado en la base (D-199, 0117):
 * precio propio → tarifa de la habitación → tarifa de la categoría. Es el mismo
 * cálculo que usan las reservas del panel y de la web.
 */
export type RoomPrice = {
  room_id: string;
  night_cents: number;
  extra_guest_cents: number;
  weekend_night_cents: number;
  weekend_extra_cents: number;
  rate_id: string | null;
  rate_name: string | null;
  source: "room" | "room_rate" | "category_rate" | "none";
  /** Cómo cobra (Paquete 23); una habitación con precio propio, siempre persona extra. */
  pricing_mode?: PricingMode;
  occupancy?: OccupancyTier[] | null;
};

/** Noches de fin de semana y regla de estadía mixta del hotel (E.130). */
export async function getWeekendConfig(
  supabase: SupabaseClient,
  hotelId: string,
): Promise<WeekendConfig> {
  const { data } = await supabase
    .from("hotels")
    .select("weekend_nights, mixed_stay_rule")
    .eq("id", hotelId)
    .maybeSingle();
  return {
    weekendNights: ((data?.weekend_nights as number[] | null) ?? DEFAULT_WEEKEND_NIGHTS).map(Number),
    rule: asMixedStayRule(data?.mixed_stay_rule),
  };
}

export async function getRoomPrices(
  supabase: SupabaseClient,
  hotelId: string,
): Promise<Map<string, RoomPrice>> {
  // Comportamiento histórico: ante un error devuelve un mapa vacío (el resto
  // de las pantallas no debe cambiar).
  return (await getRoomPricesOrNull(supabase, hotelId)) ?? new Map();
}

/**
 * Variante estricta para la pantalla Inicio: si la consulta de precios
 * falla devuelve `null` (el punto del checklist no se muestra ni como listo
 * ni como faltante), en vez de un mapa vacío indistinguible de «sin precios».
 */
export async function getRoomPricesOrNull(
  supabase: SupabaseClient,
  hotelId: string,
): Promise<Map<string, RoomPrice> | null> {
  const { data, error } = await supabase.rpc("hotel_room_prices", { p_hotel_id: hotelId });
  if (error) return null;
  return new Map(((data ?? []) as RoomPrice[]).map((p) => [p.room_id, p]));
}

/**
 * Precio que se cobra esta noche (D-203): el de fin de semana si hoy es una
 * noche de fin de semana del hotel, si no el de semana. Sin promos.
 */
export function chargedTonight(
  prices: { night_cents: number; weekend_night_cents?: number | null },
  weekendNights: readonly number[],
  todayIso: string,
): { cents: number; weekend: boolean } {
  const weekend = weekendNights.includes(isoWeekday(todayIso));
  const weekendCents = prices.weekend_night_cents ?? prices.night_cents;
  return { cents: weekend ? weekendCents : prices.night_cents, weekend };
}
