"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Traslado por tramos de un huésped en casa (D-188). */
export async function transferGuests(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const lineId = String(formData.get("lineId") ?? "");
  await requirePermission(hotelId, "reception", "operate");

  const ticketRaw = String(formData.get("ticketId") ?? "");
  const ticketId = UUID_RE.test(ticketRaw) ? ticketRaw : null;
  const fromDate = String(formData.get("fromDate") ?? "");
  const back = (error: string): never =>
    redirect(
      `/dashboard/${hotelId}/reception/traslado/${lineId}?${new URLSearchParams({
        error,
        ...(ticketId ? { ticket: ticketId } : {}),
      })}`,
    );

  if (!UUID_RE.test(lineId)) back("Datos inválidos.");
  const newRoomId = String(formData.get("newRoomId") ?? "");
  if (!UUID_RE.test(newRoomId)) back("Elegí la habitación destino.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) back("Indicá desde qué noche pasa a la nueva habitación.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("transfer_booking_room", {
    p_line_id: lineId,
    p_new_room_id: newRoomId,
    p_reason: String(formData.get("reason") ?? ""),
    p_from_date: fromDate,
    p_ticket_id: ticketId,
  });
  if (error) back(error.message);

  const result = data as { booking_code: string; from_room_code: string; to_room_code: string };
  revalidatePath(`/dashboard/${hotelId}/reception`);
  revalidatePath(`/dashboard/${hotelId}/calendar`);
  redirect(
    `/dashboard/${hotelId}/reception?tab=en-casa&ok=${encodeURIComponent(
      `${result.booking_code}: trasladada de la ${result.from_room_code} a la ${result.to_room_code}. Se conservan cargos, PIN y huéspedes.`,
    )}`,
  );
}
