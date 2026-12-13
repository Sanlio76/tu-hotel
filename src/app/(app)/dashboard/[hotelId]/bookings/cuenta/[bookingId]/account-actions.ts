"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { noticeChargeToGuest } from "@/lib/charge-notice";
import { createClient } from "@/lib/supabase/server";

function back(hotelId: string, bookingId: string, key: "ok" | "error", message: string): never {
  revalidatePath(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);
  redirect(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}?${key}=${encodeURIComponent(message)}`);
}

/** Cargo por daño descubierto después del check-out (D-190): encargado, motivo e incidencia. */
export async function addPostCheckoutCharge(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  await requirePermission(hotelId, "charges", "authorize");

  const description = String(formData.get("description") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const ticketId = String(formData.get("ticketId") ?? "");
  const amountCents = Math.round(Number(formData.get("amountPesos") ?? "0") * 100);
  if (!bookingId || description.length < 2 || amountCents <= 0) {
    back(hotelId, bookingId, "error", "Completá concepto e importe del cargo.");
  }
  if (reason.length < 3) back(hotelId, bookingId, "error", "Indicá el motivo del cargo.");
  if (!ticketId) back(hotelId, bookingId, "error", "Elegí la incidencia que respalda el cargo.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_post_checkout_charge", {
    p_booking_id: bookingId,
    p_description: description,
    p_amount_cents: amountCents,
    p_reason: reason,
    p_ticket_id: ticketId,
  });
  if (error) back(hotelId, bookingId, "error", error.message);

  const notice = await noticeChargeToGuest(supabase, bookingId, description, amountCents);
  back(hotelId, bookingId, "ok", `Cargo posterior registrado. ${notice}`);
}
