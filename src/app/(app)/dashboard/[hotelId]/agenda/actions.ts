"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { isAppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

function back(hotelId: string, message: string, ok = false): never {
  const param = ok ? "ok" : "error";
  redirect(
    `/dashboard/${hotelId}/agenda?${param}=${encodeURIComponent(message)}`,
  );
}

/** Destaca/quita un evento en la agenda pública de este hotel. */
export async function setAgendaHighlight(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  const highlight = String(formData.get("highlight") ?? "") === "true";
  if (!hotelId || !eventId) back(hotelId, "Datos inválidos.");

  await requirePermission(hotelId, "agenda", "highlight");

  const supabase = await createClient();
  try {
    const { error } = await supabase.rpc("set_agenda_hotel_highlight", {
      p_hotel_id: hotelId,
      p_event_id: eventId,
      p_highlight: highlight,
    });
    if (error) back(hotelId, error.message);
  } catch (error) {
    if (isAppError(error)) back(hotelId, error.message);
    throw error;
  }

  revalidatePath(`/dashboard/${hotelId}/agenda`);
  back(hotelId, highlight ? "Evento destacado" : "Destacado quitado", true);
}
