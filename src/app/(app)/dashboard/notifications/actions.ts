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

/** Baja lógica de una notificación (0147): deja de verse y de contar como no leída. */
export async function deleteNotification(formData: FormData) {
  await requireSession();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .is("deleted_at", null);

  revalidatePath("/dashboard/notifications");
}

/** Baja lógica en masa de las leídas (0147); las no leídas se conservan. */
export async function deleteReadNotifications() {
  await requireSession();
  const supabase = await createClient();
  // RLS limita la baja a las notificaciones de los hoteles del usuario.
  await supabase
    .from("notifications")
    .update({ deleted_at: new Date().toISOString() })
    .eq("read", true)
    .is("deleted_at", null);

  revalidatePath("/dashboard/notifications");
}

export async function markAllRead() {
  await requireSession();
  const supabase = await createClient();
  // RLS limita la actualización a las notificaciones de los hoteles del usuario.
  await supabase.from("notifications").update({ read: true }).eq("read", false);

  revalidatePath("/dashboard/notifications");
}
