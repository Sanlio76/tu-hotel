import { NextResponse } from "next/server";

import { createAnonClient } from "@/lib/supabase/anon";

const KINDS = ["views", "detail_opens", "calendar_adds", "shares", "kiosk_views"] as const;

/**
 * Registra un contador agregado de agenda (sin datos personales).
 * La validación completa (evento publicado, ciudad del hotel) ocurre en la
 * RPC `record_agenda_stat`, que es security definer.
 */
export async function POST(request: Request) {
  let body: { eventId?: string; hotelSlug?: string; kind?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const { eventId, hotelSlug, kind } = body;
  if (
    !eventId ||
    !hotelSlug ||
    !kind ||
    !(KINDS as readonly string[]).includes(kind)
  ) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const supabase = createAnonClient();
  const { data: hotel } = await supabase
    .from("hotels")
    .select("id, timezone")
    .eq("slug", hotelSlug)
    .maybeSingle();
  if (!hotel) {
    return NextResponse.json({ error: "Hotel no encontrado." }, { status: 404 });
  }

  const day = new Date().toLocaleDateString("en-CA", {
    timeZone: hotel.timezone ?? "America/Argentina/Buenos_Aires",
  });

  const { error } = await supabase.rpc("record_agenda_stat", {
    p_event_id: eventId,
    p_hotel_id: hotel.id,
    p_day: day,
    p_kind: kind,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
