"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/housekeeping?error=${encodeURIComponent(message)}`,
  );
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/housekeeping`);
  redirect(`/dashboard/${hotelId}/housekeeping?ok=${encodeURIComponent(message)}`);
}

export async function setCleanStatus(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "housekeeping", "operate");

  const roomId = String(formData.get("roomId") ?? "");
  const status = String(formData.get("status") ?? "");

  if (!roomId || !["clean", "dirty"].includes(status)) {
    fail(hotelId, "Datos inválidos.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_room_clean_status", {
    p_room_id: roomId,
    p_status: status,
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Estado actualizado");
}
