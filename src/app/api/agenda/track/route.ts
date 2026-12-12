import { NextResponse } from "next/server";

import { createAnonClient } from "@/lib/supabase/anon";

const KINDS = ["views", "detail_opens", "calendar_adds", "shares", "kiosk_views"] as const;

const RATE_LIMIT_PER_MIN = 30;
const DEDUP_WINDOW_MS = 10 * 60 * 1000;

// Estado en memoria por instancia (Workers): alcanza para frenar scripts
// simples; la fuente de verdad sigue siendo la validación en la base.
const hitsByIp = new Map<string, number[]>();
const lastByKey = new Map<string, number>();

const BOT_RE = /(bot|crawler|spider|headless|lighthouse|preview|monitor|pingdom|uptimerobot)/i;

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  return forwarded.split(",")[0]?.trim() || request.headers.get("cf-connecting-ip") || "desconocida";
}

/**
 * Registra un contador agregado de agenda (sin datos personales), con
 * límite por IP (30/min), deduplicación por dispositivo+evento+acción
 * (10 min, con id anónimo de sesión no persistente) e ignore de bots
 * evidentes. La validación evento/ciudad vive en record_agenda_stat.
 */
export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (BOT_RE.test(ua)) {
    return NextResponse.json({ ok: true, ignored: "bot" });
  }

  let body: { eventId?: string; hotelSlug?: string; kind?: string; deviceId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const { eventId, hotelSlug, kind, deviceId } = body;
  if (
    !eventId ||
    !hotelSlug ||
    !kind ||
    !(KINDS as readonly string[]).includes(kind)
  ) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const ip = clientIp(request);
  const now = Date.now();
  const windowStart = now - 60_000;
  const hits = (hitsByIp.get(ip) ?? []).filter((t) => t > windowStart);
  if (hits.length >= RATE_LIMIT_PER_MIN) {
    return NextResponse.json({ error: "Demasiadas solicitudes." }, { status: 429 });
  }
  hits.push(now);
  hitsByIp.set(ip, hits);

  const dedupKey = `${ip}|${(deviceId ?? "sin-id").slice(0, 80)}|${eventId}|${kind}`;
  const last = lastByKey.get(dedupKey);
  if (last !== undefined && now - last < DEDUP_WINDOW_MS) {
    return NextResponse.json({ ok: true, deduped: true });
  }
  lastByKey.set(dedupKey, now);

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
