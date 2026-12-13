import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Precio efectivo de cada habitación, calculado en la base (D-199, 0117):
 * precio propio → tarifa de la habitación → tarifa de la categoría. Es el mismo
 * cálculo que usan las reservas del panel y de la web.
 */
export type RoomPrice = {
  room_id: string;
  night_cents: number;
  extra_guest_cents: number;
  rate_id: string | null;
  rate_name: string | null;
  source: "room" | "room_rate" | "category_rate" | "none";
};

export async function getRoomPrices(
  supabase: SupabaseClient,
  hotelId: string,
): Promise<Map<string, RoomPrice>> {
  const { data } = await supabase.rpc("hotel_room_prices", { p_hotel_id: hotelId });
  return new Map(((data ?? []) as RoomPrice[]).map((p) => [p.room_id, p]));
}
