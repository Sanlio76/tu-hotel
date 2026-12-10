"use server";

import { redirect } from "next/navigation";

import { getClientIp } from "@/lib/client-ip";
import {
  trustedIpHeaderName,
  trustedIpRequired,
  trustedIpSignatureHeaderName,
} from "@/lib/client-ip-address";
import { sendEmail } from "@/lib/email";
import { createAnonClient } from "@/lib/supabase/anon";
import { isValidSlug } from "@/lib/slug";
import { contactEmailFromCanvas } from "@/lib/website-contact";

export async function submitWebBooking(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const hotelId = String(formData.get("hotelId") ?? "");
  const honeypot = String(formData.get("website") ?? "");

  // El slug se valida antes de cualquier redirect: viene del cliente y se
  // interpola en la URL. Un valor inválido nunca debe convertirse en una ruta.
  if (!isValidSlug(slug)) {
    redirect(`/?error=${encodeURIComponent("Solicitud inválida.")}`);
  }

  // Honeypot: los bots lo rellenan. Fingimos éxito sin tocar la base.
  if (honeypot) {
    redirect(`/h/${slug}?ok=${encodeURIComponent("Solicitud recibida.")}`);
  }

  const checkIn = String(formData.get("checkIn") ?? "").trim();
  const checkOut = String(formData.get("checkOut") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "");
  const rooms = Number(formData.get("rooms") ?? "1");
  const guestName = String(formData.get("guestName") ?? "").trim();
  const guestEmail = String(formData.get("guestEmail") ?? "").trim();
  const guestPhone = String(formData.get("guestPhone") ?? "").trim();

  if (!checkIn || !checkOut || !categoryId || !guestName || !guestEmail) {
    redirect(
      `/h/${slug}?error=${encodeURIComponent("Completá los campos obligatorios.")}`,
    );
  }

  // La IP se reenvía como cabecera de confianza: la RPC la lee desde
  // request.headers, nunca desde un parámetro que pueda inventar el llamador.
  // Con HMAC configurado, además se verifica la firma del borde antes de confiar.
  const trust = await getClientIp();
  const ip = trust.ip;

  if (trustedIpRequired() && !ip) {
    redirect(
      `/h/${slug}?error=${encodeURIComponent("No se pudo verificar tu dirección. Intentalo de nuevo.")}`,
    );
  }

  const headerName = trustedIpHeaderName();
  const signatureHeaderName = trustedIpSignatureHeaderName();
  const forward: Record<string, string> = {};
  if (headerName && ip) forward[headerName] = ip;
  if (trust.signature) forward[signatureHeaderName] = trust.signature;

  const supabase = createAnonClient(Object.keys(forward).length ? forward : undefined);

  const { data: bookingId, error } = await supabase.rpc("create_web_booking", {
    p_hotel_id: hotelId,
    p_check_in: checkIn,
    p_check_out: checkOut,
    p_category_id: categoryId,
    p_rooms: rooms,
    p_guest_name: guestName,
    p_guest_email: guestEmail,
    p_guest_phone: guestPhone,
  });

  if (error) {
    redirect(`/h/${slug}?error=${encodeURIComponent(error.message)}`);
  }

  // Número de reserva para confirmárselo al huésped.
  let code: string | null = null;
  if (bookingId) {
    const { data: webCode } = await supabase.rpc("web_booking_code", {
      p_booking_id: bookingId,
    });
    code = typeof webCode === "string" ? webCode : null;
  }

  // Aviso por email al establecimiento (simulado si no hay Resend configurado).
  try {
    const { data: content } = await supabase
      .from("website_content")
      .select("published")
      .eq("hotel_id", hotelId)
      .maybeSingle();

    const contactEmail = contactEmailFromCanvas(content?.published);

    if (contactEmail) {
      await sendEmail({
        to: contactEmail,
        subject: "Nueva solicitud de reserva",
        text: `Llegó una solicitud de reserva de ${guestName} (${guestEmail}) para ${checkIn} → ${checkOut}.`,
      });
    }
  } catch {
    // Un fallo del email no debe romper la creación de la reserva.
  }

  redirect(
    `/h/${slug}?ok=${encodeURIComponent(
      code
        ? `Solicitud recibida. Tu número de reserva es ${code}. Te contactaremos para confirmar.`
        : "Solicitud recibida. Te contactaremos para confirmar.",
    )}`,
  );
}
