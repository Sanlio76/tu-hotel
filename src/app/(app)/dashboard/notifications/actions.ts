"use server";

import { revalidatePath } from "next/cache";

import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export async function markRead(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createClient();
  await supabase.from("notifications").update({ read: true }).eq("id", id);

  revalidatePath("/dashboard/notifications");
}

export async function markAllRead() {
  await requireSession();
  const supabase = await createClient();
  // RLS limita la actualización a las notificaciones de los hoteles del usuario.
  await supabase.from("notifications").update({ read: true }).eq("read", false);

  revalidatePath("/dashboard/notifications");
}
