"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email";
import { createClient } from "@/lib/supabase/server";

type PassBooking = {
  id: string;
  code: string;
  checkin_token: string | null;
  guests: { full_name: string; email: string | null; phone: string | null } | null;
};

function back(hotelId: string, bookingId: string, key: "ok" | "error", message: string): never {
  revalidatePath(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);
  redirect(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}?${key}=${encodeURIComponent(message)}`);
}

async function loadBooking(hotelId: string, bookingId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("bookings")
    .select("id, code, checkin_token, guests(full_name, email, phone)")
    .eq("id", bookingId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  if (!data) back(hotelId, bookingId, "error", "Reserva no encontrada.");
  return { supabase, booking: data as unknown as PassBooking };
}

async function passUrl(slug: string, token: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return `https://${host}/h/${slug}/checkin/${token}`;
}

/** Marca o quita «paga en el hotel» (encargado, con motivo). */
export async function setPayAtHotel(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  await requirePermission(hotelId, "bookings", "authorize");
  const enabled = formData.get("enabled") === "true";
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_booking_pay_at_hotel", {
    p_booking_id: bookingId,
    p_enabled: enabled,
    p_reason: String(formData.get("reason") ?? ""),
  });
  if (error) back(hotelId, bookingId, "error", error.message);
  back(
    hotelId,
    bookingId,
    "ok",
    enabled ? "Marcada «paga en el hotel»: el pase quedó habilitado si está confirmada." : "Se quitó «paga en el hotel».",
  );
}

/** Envía el enlace del pase por email. Sin proveedor configurado es simulado y se dice así. */
export async function emailPass(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  const hotel = await requirePermission(hotelId, "bookings", "view");
  const { supabase, booking } = await loadBooking(hotelId, bookingId);
  const email = booking.guests?.email?.trim();
  if (!email) back(hotelId, bookingId, "error", "El huésped no tiene email cargado.");
  if (!booking.checkin_token) back(hotelId, bookingId, "error", "La reserva no tiene pase.");

  const url = await passUrl(hotel.hotelSlug, booking.checkin_token);
  let simulated = true;
  try {
    const result = await sendEmail({
      to: email,
      subject: `Tu pase de check-in · Reserva ${booking.code} · ${hotel.hotelName}`,
      text:
        `Hola. Este es el enlace de tu pase de check-in para la reserva ${booking.code}: ${url}\n` +
        "Ahí podés cargar los datos de las personas. El QR aparece cuando la reserva está confirmada y con la seña acreditada.",
    });
    simulated = result.simulated;
  } catch {
    back(hotelId, bookingId, "error", "No se pudo enviar el email. Probá de nuevo o copiá el enlace.");
  }
  const { error } = await supabase.rpc("record_pass_delivery", {
    p_booking_id: bookingId,
    p_channel: "email",
    p_simulated: simulated,
  });
  if (error) back(hotelId, bookingId, "error", error.message);
  back(
    hotelId,
    bookingId,
    "ok",
    simulated
      ? "Email simulado: todavía no hay proveedor de email configurado, así que no se envió nada. Copiá el enlace o usá WhatsApp."
      : `Email enviado a ${email}.`,
  );
}

/** Abre WhatsApp (wa.me) con el enlace del pase para el teléfono del huésped. */
export async function whatsappPass(formData: FormData) {
  const hotelId = String(formData.get("hotelId") ?? "");
  const bookingId = String(formData.get("bookingId") ?? "");
  const hotel = await requirePermission(hotelId, "bookings", "view");
  const { supabase, booking } = await loadBooking(hotelId, bookingId);
  const digits = (booking.guests?.phone ?? "").replace(/\D/g, "");
  if (digits.length < 8) back(hotelId, bookingId, "error", "El huésped no tiene un teléfono válido cargado.");
  if (!booking.checkin_token) back(hotelId, bookingId, "error", "La reserva no tiene pase.");

  const { error } = await supabase.rpc("record_pass_delivery", {
    p_booking_id: bookingId,
    p_channel: "whatsapp",
    p_simulated: false,
  });
  if (error) back(hotelId, bookingId, "error", error.message);

  const url = await passUrl(hotel.hotelSlug, booking.checkin_token);
  const message = `Hola, este es el enlace de tu pase de check-in para la reserva ${booking.code} en ${hotel.hotelName}: ${url}`;
  redirect(`https://wa.me/${digits}?text=${encodeURIComponent(message)}`);
}
