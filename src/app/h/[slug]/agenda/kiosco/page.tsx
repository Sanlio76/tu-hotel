import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";

import { agendaImageUrl, formatOccurrence } from "@/lib/agenda/display";
import { eventImageUrl, fetchCityAgenda } from "@/lib/agenda/public";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { parseLang, T } from "@/lib/translations";
import { createAnonClient } from "@/lib/supabase/anon";
import { getPublicHotel } from "@/lib/website";

import { KioskClient } from "./kiosk-client";

export const dynamic = "force-dynamic";

/**
 * Kiosco de agenda: pantalla completa, sin navegación del sitio, carrusel
 * automático y QR para seguir en el celular (ver kiosk-client).
 */
export default async function KioskPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hotel = await getPublicHotel(slug);
  if (
    !isModuleEnabled(
      { enabledModules: hotel.enabledModules, modulesConfigured: hotel.modulesConfigured },
      "agenda",
    )
  ) {
    notFound();
  }

  const lang = parseLang((await cookies()).get("lang")?.value);
  const locale = lang === "en" ? "en-US" : "es-AR";
  const t = T[lang];

  const supabase = createAnonClient();
  const events = hotel.city
    ? await fetchCityAgenda(supabase, {
        city: hotel.city,
        hotelId: hotel.id,
        timezone: hotel.timezone,
      })
    : [];

  const origin = (await headers()).get("origin") ?? "";
  const host = (await headers()).get("host") ?? "";
  const proto = host.includes("localhost") ? "http" : "https";
  const agendaUrl = `${origin || `${proto}://${host}`}/h/${slug}/agenda`;

  return (
    <KioskClient
      hotelSlug={slug}
      hotel={{ name: hotel.name, latitude: hotel.latitude, longitude: hotel.longitude }}
      agendaUrl={agendaUrl}
      emptyText={t.agendaSinEventos}
      takeawayText={lang === "en" ? "Take the agenda" : "Llevate la agenda"}
      events={events.map((event) => ({
        id: event.id,
        title: lang === "en" && event.title_en ? event.title_en : event.title,
        imageUrl: eventImageUrl(event),
        nextDateText: event.nextOccurrence
          ? formatOccurrence(
              event.nextOccurrence.starts_at,
              event.nextOccurrence.ends_at,
              hotel.timezone,
              locale,
            )
          : null,
        venueName: event.venue_name,
        address: event.address,
        latitude: event.latitude,
        longitude: event.longitude,
        description: event.description,
        videoUrl: event.kiosk_video_url,
        bgUrl: event.kiosk_bg_path ? agendaImageUrl(event.kiosk_bg_path) : null,
        logoUrl: event.kiosk_logo_path ? agendaImageUrl(event.kiosk_logo_path) : null,
        kioskLayout: event.kiosk_layout,
        kioskDescriptionPos: event.kiosk_description_pos,
        kioskAccentColor: event.kiosk_accent_color,
        contactWhatsapp: event.show_whatsapp ? event.contact_whatsapp : null,
        contactPhone: event.show_phone ? event.contact_phone : null,
        contactEmail: event.show_email ? event.contact_email : null,
        isFree: event.is_free,
        priceText: event.is_free ? null : event.price_text,
        ticketUrl: event.ticket_url,
      }))}
    />
  );
}
