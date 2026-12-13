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

  const outOfService = formData.get("outOfService") === "on";
  const oosFrom = String(formData.get("oosFrom") ?? "").trim();
  const oosUntil = String(formData.get("oosUntil") ?? "").trim();

  if (!description) fail(hotelId, "Describí la incidencia.");
  if (outOfService) {
    if (!roomId) fail(hotelId, "Elegí la habitación que queda fuera de servicio.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(oosFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(oosUntil)) {
      fail(hotelId, "Indicá desde y hasta cuándo queda fuera de servicio.");
    }
    if (oosFrom >= oosUntil) fail(hotelId, "La fecha hasta tiene que ser posterior a la fecha desde.");
  }

  const supabase = await createClient();
  const { data: ticket, error } = await supabase
    .from("maintenance_tickets")
    .insert({
      hotel_id: hotelId,
      room_id: roomId,
      description,
      priority,
      out_of_service: outOfService,
      oos_from: outOfService ? oosFrom : null,
      oos_until: outOfService ? oosUntil : null,
    })
    .select("id")
    .single();
  if (error || !ticket) fail(hotelId, error?.message ?? "No se pudo registrar la incidencia.");

  if (!outOfService) ok(hotelId, "Incidencia registrada");

  // Las reservas que ya estaban en esas fechas no se mueven solas: se avisa.
  const { data: conflicts } = await supabase.rpc("maintenance_ticket_conflicts", { p_ticket_id: ticket.id });
  const codes = ((conflicts ?? []) as { code: string | null }[]).map((c) => c.code).filter(Boolean);
  ok(
    hotelId,
    codes.length > 0
      ? `Habitación fuera de servicio y bloqueada en el Calendario. Tiene reservas en esas fechas que hay que reubicar: ${codes.join(", ")}.`
      : "Habitación fuera de servicio y bloqueada en el Calendario.",
  );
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

  ok(
    hotelId,
    status === "done" ? "Incidencia resuelta. Si la habitación estaba fuera de servicio, quedó liberada." : "Estado actualizado",
  );
}
