import { NextResponse } from "next/server";

import { isModuleEnabled } from "@/lib/hotel-modules";
import { createAnonClient } from "@/lib/supabase/anon";

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function icsDate(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** Descarga .ics con todas las fechas del evento (agenda pública). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const hotelSlug = url.searchParams.get("hotel") ?? "";
  const eventId = url.searchParams.get("event") ?? "";
  if (!hotelSlug || !eventId) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const supabase = createAnonClient();
  const { data: hotel } = await supabase
    .from("hotels")
    .select("id, slug, name, city, enabled_modules, settings")
    .eq("slug", hotelSlug)
    .maybeSingle();
  if (!hotel || !hotel.city) {
    return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  }
  const modulesConfigured = (hotel.settings as Record<string, unknown>)?.modules_configured === true;
  if (
    !isModuleEnabled(
      { enabledModules: hotel.enabled_modules ?? [], modulesConfigured },
      "agenda",
    )
  ) {
    return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  }

  const { data: event } = await supabase
    .from("agenda_events")
    .select(
      "id, title, venue_name, address, description, city, occurrences:agenda_event_occurrences(starts_at, ends_at, note)",
    )
    .eq("id", eventId)
    .eq("city", hotel.city)
    .eq("status", "published")
    .maybeSingle();
  if (!event) {
    return NextResponse.json({ error: "No encontrado." }, { status: 404 });
  }

  const occurrences = (
    (event.occurrences ?? []) as Array<{
      starts_at: string;
      ends_at: string;
      note: string | null;
    }>
  ).sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const stamp = icsDate(new Date().toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//tuhotel//Agenda//ES",
  ];
  for (const occ of occurrences) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.id}-${occ.starts_at.replace(/[^0-9]/g, "")}@tuhotel`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsDate(occ.starts_at)}`,
      `DTEND:${icsDate(occ.ends_at)}`,
      `SUMMARY:${escapeText(event.title)}`,
      `LOCATION:${escapeText([event.venue_name, event.address].filter(Boolean).join(", "))}`,
      `DESCRIPTION:${escapeText(occ.note ? `${event.description}\n${occ.note}` : event.description)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="evento-${event.id.slice(0, 8)}.ics"`,
    },
  });
}
