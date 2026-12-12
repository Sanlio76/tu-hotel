import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EventActions } from "@/components/agenda/event-actions";
import { EventVideoPlayer } from "@/components/agenda/event-video-player";
import { LocationMapButton } from "@/components/agenda/location-map";
import { SocialLinks } from "@/components/agenda/social-links";
import { Badge } from "@/components/ui/badge";
import { agendaCategoryLabel, formatOccurrence } from "@/lib/agenda/display";
import {
  fetchCityAgenda,
  hotelDayString,
  type AgendaEventPublic,
} from "@/lib/agenda/public";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { parseLang, T } from "@/lib/translations";
import { createAnonClient } from "@/lib/supabase/anon";
import { getPublicHotel } from "@/lib/website";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadEvent(slug: string, eventId: string) {
  const hotel = await getPublicHotel(slug);
  if (
    !isModuleEnabled(
      { enabledModules: hotel.enabledModules, modulesConfigured: hotel.modulesConfigured },
      "agenda",
    )
  ) {
    notFound();
  }
  if (!hotel.city || !UUID_RE.test(eventId)) notFound();
  const supabase = createAnonClient();
  const events = await fetchCityAgenda(supabase, {
    city: hotel.city,
    hotelId: hotel.id,
    timezone: hotel.timezone,
  });
  const event = events.find((e) => e.id === eventId) ?? null;
  return { hotel, supabase, event };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; eventId: string }>;
}): Promise<Metadata> {
  const { slug, eventId } = await params;
  try {
    const { event } = await loadEvent(slug, eventId);
    if (!event) return { title: "Evento" };
    const lang = parseLang((await cookies()).get("lang")?.value);
    const title = lang === "en" && event.title_en ? event.title_en : event.title;
    const description =
      lang === "en" && event.summary_en ? event.summary_en : event.summary;
    const cover = event.images[0]
      ? `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/agenda/${event.images[0].storage_path}`
      : undefined;
    return {
      title: `${title} · Agenda`,
      description,
      openGraph: {
        title,
        description,
        type: "website",
        ...(cover ? { images: [{ url: cover }] } : {}),
      },
    };
  } catch {
    return { title: "Evento" };
  }
}

function googleCalendarUrl(event: AgendaEventPublic, timezone: string): string | null {
  const occ = event.nextOccurrence;
  if (!occ) return null;
  const fmt = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${fmt(occ.starts_at)}/${fmt(occ.ends_at)}`,
    details: event.description.slice(0, 500),
    location: [event.venue_name, event.address].filter(Boolean).join(", "),
  });
  void timezone;
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Detalle público de un evento de la agenda. */
export default async function PublicAgendaEventPage({
  params,
}: {
  params: Promise<{ slug: string; eventId: string }>;
}) {
  const { slug, eventId } = await params;
  const { hotel, supabase, event } = await loadEvent(slug, eventId);
  if (!event) notFound();

  const lang = parseLang((await cookies()).get("lang")?.value);
  const locale = lang === "en" ? "en-US" : "es-AR";
  const t = T[lang];

  // Apertura del detalle (contador agregado).
  await supabase.rpc("record_agenda_stat", {
    p_event_id: event.id,
    p_hotel_id: hotel.id,
    p_day: hotelDayString(hotel.timezone),
    p_kind: "detail_opens",
  });

  const title = lang === "en" && event.title_en ? event.title_en : event.title;
  const description =
    lang === "en" && event.description_en ? event.description_en : event.description;

  const directions = event.latitude !== null && event.longitude !== null
    ? `https://www.google.com/maps/dir/?api=1&destination=${event.latitude},${event.longitude}`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        [event.venue_name, event.address].filter(Boolean).join(", "),
      )}`;

  const pagePath = `/h/${slug}/agenda/${event.id}`;
  const whatsappText = encodeURIComponent(`${title} — ${event.venue_name}`);

  return (
    <article className="mx-auto w-full max-w-3xl px-6 py-10">
      <p className="text-sm">
        <Link href={`/h/${slug}/agenda`} className="underline opacity-70 hover:opacity-100">
          ← {t.agendaTitulo}
        </Link>
      </p>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {event.is_free ? (
          <Badge tone="success">{t.agendaGratis}</Badge>
        ) : event.price_text ? (
          <Badge tone="info">{event.price_text}</Badge>
        ) : null}
      </div>
      <p className="mt-1 text-sm opacity-70">
        {agendaCategoryLabel(event.category)}
        {event.featuredPaid ? " · Destacado" : ""}
      </p>

      {event.images.length > 0 && (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {event.images.map((img) => (
            <li key={img.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/agenda/${img.storage_path}`}
                alt={img.alt_text}
                className="aspect-[16/9] w-full rounded-2xl border border-stone-200 object-cover"
              />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 space-y-6 rounded-2xl border border-stone-200 bg-white/80 p-6">
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide opacity-60">
            {t.agendaFechas}
          </h2>
          <ul className="mt-2 space-y-1 text-base">
            {event.occurrences.map((occ) => (
              <li key={occ.id}>
                {formatOccurrence(occ.starts_at, occ.ends_at, hotel.timezone, locale)}
                {occ.note && <span className="opacity-60"> · {occ.note}</span>}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide opacity-60">
            {t.agendaLugar}
          </h2>
          <p className="mt-1">
            {event.venue_name}
            {event.address ? ` · ${event.address}` : ""}
          </p>
          <div className="mt-2">
            <LocationMapButton
              variant="primary"
              label={lang === "en" ? "See map & directions" : "Ver mapa y cómo llegar"}
              venueName={event.venue_name}
              address={event.address}
              latitude={event.latitude}
              longitude={event.longitude}
              hotel={{ name: hotel.name, latitude: hotel.latitude, longitude: hotel.longitude }}
            />
          </div>
          <p className="mt-1 text-xs opacity-60">
            {lang === "en"
              ? "The map opens right here. From there you can get directions from your location in Google Maps (route, distance and time)."
              : "El mapa se abre acá mismo. Desde ahí podés abrir las indicaciones en Google Maps desde tu ubicación (recorrido, distancia y tiempo)."}
          </p>
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-block text-xs underline opacity-70 hover:opacity-100"
          >
            {t.agendaComoLlegar}
            {lang === "en" ? " from your location in Google Maps" : " desde tu ubicación en Google Maps"}
          </a>
        </section>

        <section className="whitespace-pre-wrap leading-relaxed">{description}</section>

        {event.ticket_url && (
          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wide opacity-60">
              {t.agendaEntradas}
            </h2>
            <a
              href={event.ticket_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
            >
              {t.agendaEntradas} ↗
            </a>
          </section>
        )}

        <SocialLinks links={event.social_links} />

        {(event.video_url || event.kiosk_video_url) && (
          <section>
            <EventVideoPlayer
              videoUrl={(event.video_url ?? event.kiosk_video_url) as string}
              posterUrl={
                event.images[0]
                  ? `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/agenda/${event.images[0].storage_path}`
                  : null
              }
              title={title}
            />
          </section>
        )}

        {((event.show_whatsapp && event.contact_whatsapp) ||
          (event.show_phone && event.contact_phone) ||
          (event.show_email && event.contact_email)) && (
          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wide opacity-60">
              {lang === "en" ? "Contact" : "Contacto"}
            </h2>
            {event.contact_name && <p className="mt-1 text-sm">{event.contact_name}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {event.show_whatsapp && event.contact_whatsapp && (
                <a
                  href={`https://wa.me/${event.contact_whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
                    lang === "en"
                      ? `Hi, I saw ${title} at ${hotel.name}`
                      : `Hola, vi ${title} en ${hotel.name}`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  WhatsApp
                </a>
              )}
              {event.show_phone && event.contact_phone && (
                <a
                  href={`tel:${event.contact_phone.replace(/\s+/g, "")}`}
                  className="inline-flex rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
                >
                  {lang === "en" ? "Call" : "Llamar"}
                </a>
              )}
              {event.show_email && event.contact_email && (
                <a
                  href={`mailto:${event.contact_email}?subject=${encodeURIComponent(
                    lang === "en" ? `Inquiry about ${title}` : `Consulta por ${title}`,
                  )}`}
                  className="inline-flex rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100"
                >
                  Email
                </a>
              )}
            </div>
          </section>
        )}

        <EventActions
          eventId={event.id}
          hotelSlug={slug}
          title={title}
          pageUrl={pagePath}
          icsUrl={`/api/agenda/ics?hotel=${slug}&event=${event.id}`}
          googleUrl={googleCalendarUrl(event, hotel.timezone)}
          whatsappUrl={`https://wa.me/?text=${whatsappText}`}
          labels={{
            calendar: t.agendaAgregarCalendario,
            share: t.agendaCompartir,
            copied: "✓",
          }}
        />
      </div>
    </article>
  );
}
