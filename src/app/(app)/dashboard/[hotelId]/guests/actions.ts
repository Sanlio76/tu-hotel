"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(`/dashboard/${hotelId}/guests?error=${encodeURIComponent(message)}`);
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/guests`);
  redirect(`/dashboard/${hotelId}/guests?ok=${encodeURIComponent(message)}`);
}

export async function createGuest(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "guests", "create");

  const fullName = String(formData.get("fullName") ?? "").trim();
  if (fullName.length < 2) fail(hotelId, "Completá el nombre.");

  const supabase = await createClient();
  const { error } = await supabase.from("guests").insert({
    hotel_id: hotelId,
    full_name: fullName,
    email: String(formData.get("email") ?? "").trim() || null,
    phone: String(formData.get("phone") ?? "").trim() || null,
    document: String(formData.get("document") ?? "").trim() || null,
    notes: String(formData.get("notes") ?? "").trim() || null,
    preferences: String(formData.get("preferences") ?? "").trim() || null,
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Huésped creado");
}

export async function updateGuest(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "guests", "edit");

  const guestId = String(formData.get("guestId") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!guestId || fullName.length < 2) fail(hotelId, "Datos inválidos.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("guests")
    .update({
      full_name: fullName,
      email: String(formData.get("email") ?? "").trim() || null,
      phone: String(formData.get("phone") ?? "").trim() || null,
      document: String(formData.get("document") ?? "").trim() || null,
      notes: String(formData.get("notes") ?? "").trim() || null,
      preferences: String(formData.get("preferences") ?? "").trim() || null,
    })
    .eq("id", guestId)
    .eq("hotel_id", hotelId);
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Huésped actualizado");
}
