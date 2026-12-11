import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EventPreviewCard } from "@/components/agenda/event-preview-card";
import { Badge } from "@/components/ui/badge";
import { AGENDA_CATEGORIES, formatOccurrence } from "@/lib/agenda/display";
import {
  agendaSectionOf,
  eventImageUrl,
  fetchCityAgenda,
  hotelDayString,
  type AgendaEventPublic,
  type AgendaSection,
} from "@/lib/agenda/public";
import { isModuleEnabled } from "@/lib/hotel-modules";
import { parseLang, T } from "@/lib/translations";
import { createAnonClient } from "@/lib/supabase/anon";
import { getPublicHotel } from "@/lib/website";

export const dynamic = "force-dynamic";

const SECTION_KEYS: Array<{ id: AgendaSection; labelKey: "agendaHoy" | "agendaFinDeSemana" | "agendaProximos" }> = [
  { id: "hoy", labelKey: "agendaHoy" },
  { id: "fin_de_semana", labelKey: "agendaFinDeSemana" },
  { id: "proximos", labelKey: "agendaProximos" },
];

/** Agenda pública del hotel: eventos de su ciudad, por secciones. */
export default async function PublicAgendaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ category?: string }>;
}) {
  const { slug } = await params;
  const { category } = await searchParams;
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
  const allEvents = hotel.city
    ? await fetchCityAgenda(supabase, {
        city: hotel.city,
        hotelId: hotel.id,
        timezone: hotel.timezone,
      })
    : [];

  // Contadores de vistas por evento mostrado (agregados, sin datos personales).
  if (allEvents.length > 0) {
    const day = hotelDayString(hotel.timezone);
    await Promise.allSettled(
      allEvents.map((event) =>
        supabase.rpc("record_agenda_stat", {
          p_event_id: event.id,
          p_hotel_id: hotel.id,
          p_day: day,
          p_kind: "views",
        }),
      ),
    );
  }

  const events = category
    ? allEvents.filter((e) => e.category === category)
    : allEvents;

  const titleOf = (e: AgendaEventPublic) =>
    lang === "en" && e.title_en ? e.title_en : e.title;

  const chipClass = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "border-[var(--site-primary)] bg-[var(--site-primary)] text-white"
        : "border-stone-300 bg-white/70 hover:border-stone-400"
    }`;

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">{t.agendaTitulo}</h1>
      <p className="mt-1 text-sm opacity-70">
        {hotel.name} · {hotel.city ?? ""}
      </p>

      <nav aria-label={t.categoria} className="mt-6 flex flex-wrap gap-2">
        <Link href={`/h/${slug}/agenda`} className={chipClass(!category)}>
          {t.agendaTodas}
        </Link>
        {AGENDA_CATEGORIES.map((c) => (
          <Link
            key={c.value}
            href={`/h/${slug}/agenda?category=${c.value}`}
            className={chipClass(category === c.value)}
          >
            {c.label}
          </Link>
        ))}
      </nav>

      {events.length === 0 ? (
        <p className="mt-10 rounded-2xl border border-stone-200 bg-white/70 p-6 text-center text-sm">
          {t.agendaSinEventos}
        </p>
      ) : category ? (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <li key={event.id}>
              <Link href={`/h/${slug}/agenda/${event.id}`} className="block transition-transform hover:-translate-y-0.5">
                <EventPreviewCard
                  title={titleOf(event)}
                  imageUrl={eventImageUrl(event)}
                  imageAlt={event.images[0]?.alt_text ?? ""}
                  nextDateText={
                    event.nextOccurrence
                      ? formatOccurrence(event.nextOccurrence.starts_at, event.nextOccurrence.ends_at, hotel.timezone, locale)
                      : null
                  }
                  venueName={event.venue_name}
                  isFree={event.is_free}
                  priceText={event.is_free ? null : event.price_text}
                />
                {event.featuredPaid && (
                  <span className="mt-2 inline-block">
                    <Badge tone="info">Destacado</Badge>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        SECTION_KEYS.map((section) => {
          const sectionEvents = events.filter(
            (e) => agendaSectionOf(e, hotel.timezone) === section.id,
          );
          if (sectionEvents.length === 0) return null;
          return (
            <section key={section.id} className="mt-10">
              <h2 className="text-xl font-semibold">{t[section.labelKey]}</h2>
              <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {sectionEvents.map((event) => (
                  <li key={event.id}>
                    <Link href={`/h/${slug}/agenda/${event.id}`} className="block transition-transform hover:-translate-y-0.5">
                      <EventPreviewCard
                        title={titleOf(event)}
                        imageUrl={eventImageUrl(event)}
                        imageAlt={event.images[0]?.alt_text ?? ""}
                        nextDateText={
                          event.nextOccurrence
                            ? formatOccurrence(event.nextOccurrence.starts_at, event.nextOccurrence.ends_at, hotel.timezone, locale)
                            : null
                        }
                        venueName={event.venue_name}
                        isFree={event.is_free}
                        priceText={event.is_free ? null : event.price_text}
                      />
                      {event.featuredPaid && (
                        <span className="mt-2 inline-block">
                          <Badge tone="info">Destacado</Badge>
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
