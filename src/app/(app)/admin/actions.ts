"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePlatformAdmin } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

function fail(message: string): never {
  redirect(`/admin?error=${encodeURIComponent(message)}`);
}

export async function createHotel(formData: FormData) {
  await requirePlatformAdmin();

  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();

  if (!slug || !name) fail("Completá slug y nombre del hotel.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_hotel", {
    p_slug: slug,
    p_name: name,
  });

  if (error) fail(error.message);

  revalidatePath("/admin");
  redirect("/admin?ok=Hotel%20creado");
}

export async function setHotelStatus(formData: FormData) {
  await requirePlatformAdmin();

  const hotelId = String(formData.get("hotelId") ?? "");
  const status = String(formData.get("status") ?? "");

  if (!hotelId || !["active", "suspended"].includes(status)) {
    fail("Datos inválidos.");
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_hotel_status", {
      p_hotel_id: hotelId,
      p_status: status,
    });
    if (error) fail(error.message);
  } catch (error) {
    if (isAppError(error)) fail(error.message);
    throw error;
  }

  revalidatePath("/admin");
  redirect("/admin?ok=Estado%20actualizado");
}
