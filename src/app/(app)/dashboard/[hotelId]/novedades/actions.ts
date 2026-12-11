"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string, day?: string): never {
  const params = new URLSearchParams({ error: message });
  if (day) params.set("day", day);
  redirect(`/dashboard/${hotelId}/novedades?${params.toString()}`);
}

/** Crea una novedad de turno (notes.create). */
export async function createShiftNote(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "notes", "create");

  const body = String(formData.get("body") ?? "").trim();
  const priority = String(formData.get("priority") ?? "normal");
  const roomId = String(formData.get("roomId") ?? "").trim() || null;
  const bookingId = String(formData.get("bookingId") ?? "").trim() || null;
  if (body.length < 2) fail(hotelId, "Escribí la novedad.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_shift_note", {
    p_hotel_id: hotelId,
    p_body: body,
    p_room_id: roomId,
    p_booking_id: bookingId,
    p_priority: priority,
  });
  if (error) fail(hotelId, error.message);

  revalidatePath(`/dashboard/${hotelId}/novedades`);
  redirect(
    `/dashboard/${hotelId}/novedades?ok=${encodeURIComponent("Novedad creada")}`,
  );
}

/** Marca una novedad como resuelta (notes.resolve), conservando el filtro de fecha. */
export async function resolveShiftNote(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "notes", "resolve");

  const noteId = String(formData.get("noteId") ?? "");
  const day = String(formData.get("day") ?? "").trim();
  const from = String(formData.get("from") ?? "").trim();
  const to = String(formData.get("to") ?? "").trim();
  if (!noteId) fail(hotelId, "Novedad inválida.", day || undefined);

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_shift_note", {
    p_note_id: noteId,
  });
  if (error) fail(hotelId, error.message, day || undefined);

  revalidatePath(`/dashboard/${hotelId}/novedades`);
  const params = new URLSearchParams({ ok: "Novedad resuelta" });
  if (day) params.set("day", day);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  redirect(`/dashboard/${hotelId}/novedades?${params.toString()}`);
}
