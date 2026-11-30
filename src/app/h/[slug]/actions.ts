"use server";

import { redirect } from "next/navigation";

import { getClientIp } from "@/lib/client-ip";
import { trustedIpHeaderName } from "@/lib/client-ip-address";
import { sendEmail } from "@/lib/email";
import { createAnonClient } from "@/lib/supabase/anon";

export async function submitWebBooking(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const hotelId = String(formData.get("hotelId") ?? "");
  const honeypot = String(formData.get("website") ?? "");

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
  const ip = (await getClientIp())?.slice(0, 64) ?? null;
  const headerName = trustedIpHeaderName();
  const supabase = createAnonClient(headerName && ip ? { [headerName]: ip } : undefined);

  const { error } = await supabase.rpc("create_web_booking", {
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

  // Aviso por email al establecimiento (simulado si no hay Resend configurado).
  try {
    const { data: content } = await supabase
      .from("website_content")
      .select("published")
      .eq("hotel_id", hotelId)
      .maybeSingle();

    const published = content?.published as
      | { blocks?: Array<{ type: string; content: { email?: string } }> }
      | null;
    const contactEmail = published?.blocks?.find((b) => b.type === "contact")
      ?.content?.email;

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
    `/h/${slug}?ok=${encodeURIComponent("Solicitud recibida. Te contactaremos para confirmar.")}`,
  );
}
