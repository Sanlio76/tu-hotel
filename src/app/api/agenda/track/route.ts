import { NextResponse } from "next/server";

import { getClientIp } from "@/lib/client-ip";
import { createAdminClient } from "@/lib/supabase/admin";

const KINDS = ["views", "detail_opens", "calendar_adds", "shares", "kiosk_views"] as const;
const MAX_EVENTS = 100;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BOT_RE = /(bot|crawler|spider|headless|lighthouse|preview|monitor|pingdom|uptimerobot)/i;

type GuardedResult = {
  limited: boolean;
  recorded: number;
  deduped: number;
  skipped: number;
};

/**
 * Registra contadores agregados de agenda (sin datos personales).
 *
 * El límite por IP (30/min) y la deduplicación por dispositivo+evento+acción
 * (10 min) viven en la base (`record_agenda_stats_guarded`, 0103): valen para
 * todas las instancias del servidor a la vez. La IP sale solo de la cabecera de
 * confianza de la plataforma (`TRUSTED_IP_HEADER`), nunca de `x-forwarded-for`,
 * y la base la guarda solo como hash con sal, por minutos. Los bots evidentes se
 * ignoran. Acepta un evento (`eventId`) o un lote (`eventIds`, hasta 100) que
 * cuenta como una sola llamada para el límite.
 */
export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (BOT_RE.test(ua)) {
    return NextResponse.json({ ok: true, ignored: "bot" });
  }

  let body: {
    eventId?: unknown;
    eventIds?: unknown;
    hotelSlug?: unknown;
    kind?: unknown;
    deviceId?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const rawIds = Array.isArray(body.eventIds) ? body.eventIds : [body.eventId];
  const eventIds = [...new Set(rawIds.filter((id): id is string => typeof id === "string" && UUID_RE.test(id)))];
  const hotelSlug = typeof body.hotelSlug === "string" ? body.hotelSlug.trim().slice(0, 120) : "";
  const kind = typeof body.kind === "string" ? body.kind : "";
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.slice(0, 80) : "";

  if (
    eventIds.length === 0 ||
    eventIds.length > MAX_EVENTS ||
    !hotelSlug ||
    !(KINDS as readonly string[]).includes(kind)
  ) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const { ip } = await getClientIp();

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("record_agenda_stats_guarded", {
    p_event_ids: eventIds,
    p_hotel_slug: hotelSlug,
    p_kind: kind,
    p_ip: ip,
    p_device: deviceId || null,
  });

  if (error) {
    const notFound = error.code === "P0002";
    return NextResponse.json(
      { error: notFound ? "Hotel no encontrado." : "Datos inválidos." },
      { status: notFound ? 404 : 400 },
    );
  }

  const result = data as GuardedResult;
  if (result.limited) {
    return NextResponse.json({ error: "Demasiadas solicitudes." }, { status: 429 });
  }

  return NextResponse.json({
    ok: true,
    recorded: result.recorded,
    deduped: result.recorded === 0 && result.deduped > 0,
  });
}
