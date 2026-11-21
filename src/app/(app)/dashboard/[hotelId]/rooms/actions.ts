"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/rooms?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/rooms`);
  redirect(`/dashboard/${hotelId}/rooms?ok=${encodeURIComponent(message)}`);
}

export async function createCategory(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "create");

  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim().toLowerCase();
  const pesos = Number(formData.get("basePricePesos") ?? "0");
  const defaultOccupancy = Number(formData.get("defaultOccupancy") ?? "1");
  const maxOccupancy = Number(formData.get("maxOccupancy") ?? "2");

  if (!name || !code) fail(hotelId, "Completá el nombre y el código de la categoría.");
  if (!Number.isFinite(pesos) || pesos < 0) fail(hotelId, "El precio base no es válido.");

  const supabase = await createClient();
  const { error } = await supabase.from("room_categories").insert({
    hotel_id: hotelId,
    name,
    code,
    base_price_cents: Math.round(pesos * 100),
    default_occupancy: defaultOccupancy,
    max_occupancy: maxOccupancy,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Categoría creada");
}

export async function createRoom(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "create");

  const code = String(formData.get("code") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "").trim() || null;
  const floor = String(formData.get("floor") ?? "").trim() || null;

  if (!code) fail(hotelId, "Completá el número o nombre de la habitación.");

  const supabase = await createClient();
  const { error } = await supabase.from("rooms").insert({
    hotel_id: hotelId,
    code,
    category_id: categoryId,
    floor,
  });

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Habitación creada");
}

export async function setRoomStatus(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "rooms", "edit");

  const roomId = String(formData.get("roomId") ?? "");
  const status = String(formData.get("status") ?? "");

  if (!roomId || !["active", "inactive"].includes(status)) {
    fail(hotelId, "Datos inválidos.");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("rooms")
    .update({ status })
    .eq("id", roomId)
    .eq("hotel_id", hotelId);

  if (error) fail(hotelId, error.message);
  ok(hotelId, "Estado actualizado");
}
