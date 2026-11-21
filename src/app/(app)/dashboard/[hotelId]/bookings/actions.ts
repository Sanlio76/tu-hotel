"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/bookings/new?error=${encodeURIComponent(message)}`,
  );
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/bookings`);
  redirect(`/dashboard/${hotelId}/bookings?ok=${encodeURIComponent(message)}`);
}

export async function createBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "bookings", "create");

  const checkIn = String(formData.get("checkIn") ?? "").trim();
  const checkOut = String(formData.get("checkOut") ?? "").trim();
  const roomIds = formData.getAll("roomId").map(String);
  const guestName = String(formData.get("guestName") ?? "").trim();
  const guestEmail = String(formData.get("guestEmail") ?? "").trim();
  const guestPhone = String(formData.get("guestPhone") ?? "").trim();
  const adults = Number(formData.get("adults") ?? "1");
  const children = Number(formData.get("children") ?? "0");
  const origin = String(formData.get("origin") ?? "phone");
  const notes = String(formData.get("notes") ?? "").trim();
  const status = String(formData.get("status") ?? "confirmed");

  if (!guestName) fail(hotelId, "Completá el nombre del huésped.");
  if (!checkIn || !checkOut) fail(hotelId, "Completá las fechas.");
  if (checkIn >= checkOut) fail(hotelId, "La salida debe ser posterior al ingreso.");
  if (roomIds.length === 0) fail(hotelId, "Seleccioná al menos una habitación.");
  if (!["confirmed", "pending"].includes(status)) fail(hotelId, "Estado inválido.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_booking", {
    p_hotel_id: hotelId,
    p_check_in: checkIn,
    p_check_out: checkOut,
    p_room_ids: roomIds,
    p_guest_name: guestName,
    p_guest_email: guestEmail || null,
    p_guest_phone: guestPhone || null,
    p_adults: adults,
    p_children: children,
    p_origin: origin,
    p_status: status,
    p_notes: notes || null,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Reserva creada");
}
