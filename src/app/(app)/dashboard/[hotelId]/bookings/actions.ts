"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function failNew(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/bookings/new?error=${encodeURIComponent(message)}`,
  );
}

function failList(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/bookings?error=${encodeURIComponent(message)}`,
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

  if (!guestName) failNew(hotelId, "Completá el nombre del huésped.");
  if (!checkIn || !checkOut) failNew(hotelId, "Completá las fechas.");
  if (checkIn >= checkOut) failNew(hotelId, "La salida debe ser posterior al ingreso.");
  if (roomIds.length === 0) failNew(hotelId, "Seleccioná al menos una habitación.");
  if (!["confirmed", "pending"].includes(status)) failNew(hotelId, "Estado inválido.");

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

  if (error) failNew(hotelId, error.message);
  ok(hotelId, "Reserva creada");
}

async function transition(
  hotelId: string,
  fnName: string,
  module: string,
  action: string,
  formData: FormData,
  successMessage: string,
) {
  await requirePermission(hotelId, module, action);
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!bookingId) failList(hotelId, "Reserva inválida.");

  const supabase = await createClient();
  const { error } = await supabase.rpc(fnName, { p_booking_id: bookingId });
  if (error) failList(hotelId, error.message);
  ok(hotelId, successMessage);
}

export async function confirmBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transition(
    hotelId, "confirm_booking", "bookings", "edit", formData, "Reserva confirmada",
  );
}

export async function cancelBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transition(
    hotelId, "cancel_booking", "bookings", "cancel", formData, "Reserva cancelada",
  );
}

export async function checkInBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transition(
    hotelId, "check_in_booking", "reception", "operate", formData, "Check-in registrado",
  );
}

export async function checkOutBooking(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transition(
    hotelId, "check_out_booking", "reception", "operate", formData, "Check-out registrado",
  );
}

export async function markNoShow(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await transition(
    hotelId, "mark_no_show", "reception", "operate", formData, "No-show registrado",
  );
}
