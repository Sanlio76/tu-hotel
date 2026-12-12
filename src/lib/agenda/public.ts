import type { SupabaseClient } from "@supabase/supabase-js";

import { agendaImageUrl } from "./display";

export type AgendaOccurrence = {
  id: string;
  starts_at: string;
  ends_at: string;
  note: string | null;
};

export type AgendaEventPublic = {
  id: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  venue_name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  is_free: boolean;
  price_text: string | null;
  ticket_url: string | null;
  social_links: Record<string, string>;
  title_en: string | null;
  summary_en: string | null;
  description_en: string | null;
  published_at: string | null;
  kiosk_layout: string;
  kiosk_description_pos: string;
  kiosk_bg_path: string | null;
  kiosk_logo_path: string | null;
  kiosk_video_url: string | null;
  kiosk_accent_color: string | null;
  video_url: string | null;
  contact_name: string | null;
  contact_whatsapp: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  show_whatsapp: boolean;
  show_phone: boolean;
  show_email: boolean;
  occurrences: AgendaOccurrence[];
  images: Array<{ id: string; storage_path: string; alt_text: string; sort_order: number }>;
  /** Próxima ocurrencia no terminada (según la zona del hotel). */
  nextOccurrence: AgendaOccurrence | null;
  featuredPaid: boolean;
  highlightedByHotel: boolean;
};

type EventRow = Omit<AgendaEventPublic, "nextOccurrence" | "featuredPaid" | "highlightedByHotel" | "occurrences" | "images"> & {
  occurrences: AgendaOccurrence[] | null;
  images: AgendaEventPublic["images"] | null;
  organizer: unknown;
};

/** Día del hotel (YYYY-MM-DD) para un instante dado. */
export function hotelDayString(timezone: string, date: Date = new Date()): string {
  return date.toLocaleDateString("en-CA", { timeZone: timezone });
}

/** Día del hotel de una ocurrencia (su inicio). */
export function occurrenceDay(occ: { starts_at: string }, timezone: string): string {
  return hotelDayString(timezone, new Date(occ.starts_at));
}

/**
 * Lee la agenda pública de una ciudad con el cliente dado (anónimo en el
 * sitio, del usuario en el panel): solo publicados, sin los ya terminados.
 * Orden: destacado pago vigente → destacado del hotel → próxima fecha.
 */
export async function fetchCityAgenda(
  supabase: SupabaseClient,
  opts: { city: string; hotelId: string; timezone: string },
): Promise<AgendaEventPublic[]> {
  const { data } = await supabase
    .from("agenda_events")
    .select(
      "id, title, summary, description, category, venue_name, address, latitude, longitude, is_free, price_text, ticket_url, social_links, title_en, summary_en, description_en, published_at, kiosk_layout, kiosk_description_pos, kiosk_bg_path, kiosk_logo_path, kiosk_video_url, kiosk_accent_color, video_url, contact_name, contact_whatsapp, contact_phone, contact_email, show_whatsapp, show_phone, show_email, occurrences:agenda_event_occurrences(id, starts_at, ends_at, note), images:agenda_event_images(id, storage_path, alt_text, sort_order)",
    )
    .eq("city", opts.city)
    .eq("status", "published")
    .limit(200);
  const rows = (data ?? []) as unknown as Array<EventRow & { occurrences: AgendaOccurrence[] | null }>;

  const todayStr = hotelDayString(opts.timezone);
  const events: AgendaEventPublic[] = rows
    .map((row) => {
      const occurrences = [...(row.occurrences ?? [])].sort((a, b) =>
        a.starts_at.localeCompare(b.starts_at),
      );
      const nextOccurrence =
        occurrences.find(
          (occ) => hotelDayString(opts.timezone, new Date(occ.ends_at)) >= todayStr,
        ) ?? null;
      return {
        id: row.id,
        title: row.title,
        summary: row.summary,
        description: row.description,
        category: row.category,
        venue_name: row.venue_name,
        address: row.address,
        latitude: row.latitude,
        longitude: row.longitude,
        is_free: row.is_free,
        price_text: row.price_text,
        ticket_url: row.ticket_url,
        social_links: (row.social_links ?? {}) as Record<string, string>,
        title_en: row.title_en,
        summary_en: row.summary_en,
        description_en: row.description_en,
        published_at: row.published_at,
        kiosk_layout: row.kiosk_layout ?? "clasico",
        kiosk_description_pos: row.kiosk_description_pos ?? "hidden",
        kiosk_bg_path: row.kiosk_bg_path ?? null,
        kiosk_logo_path: row.kiosk_logo_path ?? null,
        kiosk_video_url: row.kiosk_video_url ?? null,
        kiosk_accent_color: row.kiosk_accent_color ?? null,
        video_url: row.video_url ?? null,
        contact_name: row.contact_name ?? null,
        contact_whatsapp: row.contact_whatsapp ?? null,
        contact_phone: row.contact_phone ?? null,
        contact_email: row.contact_email ?? null,
        show_whatsapp: row.show_whatsapp ?? false,
        show_phone: row.show_phone ?? false,
        show_email: row.show_email ?? false,
        occurrences,
        images: [...(row.images ?? [])].sort((a, b) => a.sort_order - b.sort_order),
        nextOccurrence,
        featuredPaid: false,
        highlightedByHotel: false,
      } satisfies AgendaEventPublic;
    })
    .filter((event) => event.nextOccurrence !== null);

  if (events.length === 0) return events;

  const today = todayStr;
  const { data: featuredData } = await supabase
    .from("agenda_featured")
    .select("event_id, from_date, to_date")
    .in(
      "event_id",
      events.map((e) => e.id),
    )
    .lte("from_date", today)
    .gte("to_date", today);
  const featuredIds = new Set(
    ((featuredData ?? []) as Array<{ event_id: string }>).map((f) => f.event_id),
  );

  const { data: highlightData } = await supabase
    .from("agenda_hotel_highlights")
    .select("event_id")
    .eq("hotel_id", opts.hotelId)
    .in(
      "event_id",
      events.map((e) => e.id),
    );
  const highlightIds = new Set(
    ((highlightData ?? []) as Array<{ event_id: string }>).map((h) => h.event_id),
  );

  for (const event of events) {
    event.featuredPaid = featuredIds.has(event.id);
    event.highlightedByHotel = highlightIds.has(event.id);
  }

  events.sort((a, b) => {
    if (a.featuredPaid !== b.featuredPaid) return a.featuredPaid ? -1 : 1;
    if (a.highlightedByHotel !== b.highlightedByHotel) {
      return a.highlightedByHotel ? -1 : 1;
    }
    return a.nextOccurrence!.starts_at.localeCompare(b.nextOccurrence!.starts_at);
  });

  return events;
}

export type AgendaSection = "hoy" | "fin_de_semana" | "proximos";

/** Sección de un evento según su próxima fecha (zona del hotel). */
export function agendaSectionOf(event: AgendaEventPublic, timezone: string): AgendaSection {
  if (!event.nextOccurrence) return "proximos";
  const day = occurrenceDay(event.nextOccurrence, timezone);
  const today = hotelDayString(timezone);
  if (day === today) return "hoy";
  // Domingo de esta semana (en la zona del hotel).
  const weekday = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: timezone,
    weekday: "short",
  });
  const dowIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
  const daysToSunday = dowIndex === -1 ? 2 : (7 - dowIndex) % 7;
  const sundayDate = new Date(`${today}T12:00:00Z`);
  sundayDate.setUTCDate(sundayDate.getUTCDate() + daysToSunday);
  const sundayStr = sundayDate.toISOString().slice(0, 10);
  const fridayDate = new Date(sundayDate);
  fridayDate.setUTCDate(fridayDate.getUTCDate() - 2);
  const fridayStr = fridayDate.toISOString().slice(0, 10);
  // La comparación por texto YYYY-MM-DD vale porque ambas fechas usan el día del hotel.
  if (day >= fridayStr && day <= sundayStr) return "fin_de_semana";
  return "proximos";
}

export function eventImageUrl(event: AgendaEventPublic): string | null {
  const first = event.images[0];
  return first ? agendaImageUrl(first.storage_path) : null;
}
