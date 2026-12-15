import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

const CAPTURAS = "D:/Desktop/IMAGENES";

function isoPlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe("Mi estadía: agenda de actividades (Paquete 24, Paso 3)", () => {
  test("muestra los próximos eventos con enlace; sin módulo Agenda no hay sección", async ({ page }) => {
    test.setTimeout(150_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, slug, city, enabled_modules, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const orig = {
      city: hotel!.city as string | null,
      enabled_modules: (hotel!.enabled_modules ?? []) as string[],
      settings: (hotel!.settings ?? {}) as Record<string, unknown>,
    };

    const { data: organizer } = await db
      .from("agenda_organizers")
      .select("id")
      .eq("name", "E2E Municipalidad")
      .single();
    test.skip(!organizer, "falta el organizador E2E de la agenda");

    const stamp = Date.now();
    const titleEs = `QA Agenda Portal ${stamp}`;
    const titleEn = `QA Agenda EN ${stamp}`;
    let eventId: string | null = null;
    let bookingId: string | null = null;
    let guestId: string | null = null;
    try {
      const { data: event, error: eventError } = await db
        .from("agenda_events")
        .insert({
          organizer_id: organizer!.id,
          city: "chascomus",
          title: titleEs,
          title_en: titleEn,
          summary: "Resumen QA",
          description: "Descripción QA del evento.",
          category: "musica",
          venue_name: "Plaza QA",
          address: "Calle Falsa 123",
          is_free: true,
          status: "published",
          published_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (eventError) throw new Error(`No se pudo crear el evento QA: ${eventError.message}`);
      eventId = event!.id as string;
      const start = new Date(Date.now() + 86_400_000);
      start.setHours(20, 0, 0, 0);
      const { error: occError } = await db.from("agenda_event_occurrences").insert({
        event_id: eventId,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
      });
      if (occError) throw new Error(`No se pudo crear la fecha QA: ${occError.message}`);

      await db
        .from("hotels")
        .update({
          city: "chascomus",
          enabled_modules: Array.from(new Set([...orig.enabled_modules, "agenda"])),
          settings: { ...orig.settings, modules_configured: true },
        })
        .eq("id", hotelId);

      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Portal Agenda",
          email: `qa-agenda-${stamp}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-AGDA-${stamp}`,
          guest_id: guestId,
          check_in: isoPlus(0),
          check_out: isoPlus(2),
          adults: 2,
          children: 0,
          status: "checked_in",
          total_cents: 50000,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;
      const stay = `/h/${slug}/mi-estadia/${booking!.checkin_token}`;

      await mkdir(CAPTURAS, { recursive: true });

      // Español, celular y escritorio: la sección lista el evento con su enlace.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(stay);
      const seccion = page.locator("section", { has: page.getByRole("heading", { name: "Actividades" }) });
      await expect(page.getByRole("heading", { name: "Actividades" })).toBeVisible();
      const enlace = page.getByRole("link", { name: new RegExp(titleEs) });
      await expect(enlace).toBeVisible();
      await expect(enlace).toHaveAttribute("href", `/h/${slug}/agenda/${eventId}`);
      await seccion.scrollIntoViewIfNeeded();
      await seccion.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-agenda-390.png` });

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(enlace).toBeVisible();
      await seccion.scrollIntoViewIfNeeded();
      await seccion.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-agenda-1440.png` });

      // El enlace lleva a la página pública del evento.
      await enlace.click();
      await expect(page).toHaveURL(new RegExp(`/agenda/${eventId}`));
      await expect(page.getByText("Descripción QA del evento.")).toBeVisible();

      // Inglés: título del evento en inglés si está cargado.
      await page.context().addCookies([{ name: "lang", value: "en", url: "http://localhost:3100/" }]);
      await page.goto(stay);
      await expect(page.getByRole("heading", { name: "Activities" })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(titleEn) })).toBeVisible();
      await page.context().addCookies([{ name: "lang", value: "es", url: "http://localhost:3100/" }]);

      // Sin módulo Agenda activo, la sección no se muestra.
      await db
        .from("hotels")
        .update({ enabled_modules: orig.enabled_modules.filter((m) => m !== "agenda") })
        .eq("id", hotelId);
      await page.goto(stay);
      await expect(page.getByRole("heading", { name: "Actividades" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: new RegExp(titleEs) })).toHaveCount(0);
    } finally {
      if (eventId) {
        await db.from("agenda_event_occurrences").delete().eq("event_id", eventId);
        await db.from("agenda_events").delete().eq("id", eventId);
      }
      if (bookingId) {
        await db.from("booking_charges").delete().eq("booking_id", bookingId);
        await db.from("booking_rooms").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db
        .from("hotels")
        .update({ city: orig.city, enabled_modules: orig.enabled_modules, settings: orig.settings })
        .eq("id", hotelId);
    }
  });
});
