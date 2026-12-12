import { existsSync } from "node:fs";

import { expect, request, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

test.describe("agenda: tracking anti-spam", () => {
  test("1000 llamadas del mismo dispositivo no suman 1000 vistas", async ({ baseURL }) => {
    test.setTimeout(240_000);

    const admin = serviceClient();
    const { data: organizer } = await admin
      .from("agenda_organizers")
      .select("id")
      .eq("name", "E2E Municipalidad")
      .single();
    const stamp = Date.now();
    const { data: event } = await admin
      .from("agenda_events")
      .insert({
        organizer_id: organizer!.id,
        city: "chascomus",
        title: `Track E2E ${stamp}`,
        summary: "Resumen",
        description: "Descripción.",
        category: "cultura",
        venue_name: "Plaza E2E",
        status: "published",
        published_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    const eventId = event!.id as string;

    try {
      // IP de documentación al azar por corrida: en la build local es la
      // cabecera de confianza (TRUSTED_IP_HEADER); en Cloudflare la plataforma
      // la reemplaza por la IP real.
      const fakeIp = `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
      const api = await request.newContext({
        baseURL,
        extraHTTPHeaders: { "cf-connecting-ip": fakeIp },
      });
      const deviceId = `e2e-spam-${stamp}`;
      let okCount = 0;
      const BATCH = 50;
      for (let sent = 0; sent < 1000; sent += BATCH) {
        const results = await Promise.all(
          Array.from({ length: BATCH }, () =>
            api.post("/api/agenda/track", {
              data: { eventId, hotelSlug: "demo-giraldilla", kind: "views", deviceId },
            }),
          ),
        );
        okCount += results.filter((r) => r.ok()).length;
      }
      // Límite por IP (30/min) en la base + deduplicación: lejos de 1000,
      // aunque los pedidos vayan en paralelo a distintas instancias (0103).
      expect(okCount).toBeLessThan(100);

      const { data: stats } = await admin
        .from("agenda_event_stats")
        .select("views")
        .eq("event_id", eventId);
      const totalViews = ((stats ?? []) as Array<{ views: number }>).reduce(
        (acc, s) => acc + s.views,
        0,
      );
      expect(totalViews).toBeLessThanOrEqual(1);
    } finally {
      await admin.from("agenda_event_stats").delete().eq("event_id", eventId);
      await admin.from("agenda_events").delete().eq("id", eventId);
    }
  });
});
