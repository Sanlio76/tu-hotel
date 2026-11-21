"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/calendar?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/calendar`);
  redirect(`/dashboard/${hotelId}/calendar?ok=${encodeURIComponent(message)}`);
}

export async function createBlock(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "edit");

  const roomId = String(formData.get("roomId") ?? "").trim() || null;
  const reason = String(formData.get("reason") ?? "").trim();
  const checkIn = String(formData.get("checkIn") ?? "").trim();
  const checkOut = String(formData.get("checkOut") ?? "").trim();

  if (!reason) fail(hotelId, "Indicá el motivo del bloqueo.");
  if (!checkIn || !checkOut) fail(hotelId, "Completá las fechas de inicio y fin.");
  if (checkIn >= checkOut) fail(hotelId, "La fecha de fin debe ser posterior a la de inicio.");

  const supabase = await createClient();
  const { error } = await supabase.from("room_blocks").insert({
    hotel_id: hotelId,
    room_id: roomId,
    reason,
    check_in: checkIn,
    check_out: checkOut,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Bloqueo creado");
}

export async function deleteBlock(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "edit");

  const blockId = String(formData.get("blockId") ?? "");
  if (!blockId) fail(hotelId, "Bloqueo inválido.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("room_blocks")
    .delete()
    .eq("id", blockId)
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Bloqueo eliminado");
}
