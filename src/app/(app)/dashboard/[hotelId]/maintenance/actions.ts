"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

function fail(hotelId: string, message: string): never {
  redirect(
    `/dashboard/${hotelId}/maintenance?error=${encodeURIComponent(message)}`,
  );
}

function ok(hotelId: string, message: string): never {
  revalidatePath(`/dashboard/${hotelId}/maintenance`);
  redirect(`/dashboard/${hotelId}/maintenance?ok=${encodeURIComponent(message)}`);
}

export async function createTicket(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "maintenance", "create");

  const description = String(formData.get("description") ?? "").trim();
  const roomId = String(formData.get("roomId") ?? "").trim() || null;
  const priority = String(formData.get("priority") ?? "normal");

  if (!description) fail(hotelId, "Describí la incidencia.");

  const supabase = await createClient();
  const { error } = await supabase.from("maintenance_tickets").insert({
    hotel_id: hotelId,
    room_id: roomId,
    description,
    priority,
  });
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Incidencia registrada");
}

export async function setTicketStatus(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  await requirePermission(hotelId, "maintenance", "manage");

  const ticketId = String(formData.get("ticketId") ?? "");
  const status = String(formData.get("status") ?? "");

  if (!ticketId || !["open", "in_progress", "done"].includes(status)) {
    fail(hotelId, "Datos inválidos.");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("maintenance_tickets")
    .update({
      status,
      resolved_at: status === "done" ? new Date().toISOString() : null,
    })
    .eq("id", ticketId)
    .eq("hotel_id", hotelId);
  if (error) fail(hotelId, error.message);

  ok(hotelId, "Estado actualizado");
}
