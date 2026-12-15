import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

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

test.describe("Mi estadía: contenido del hotel (Paquete 24, Paso 1)", () => {
  test("información, reglas y horarios se ven en el portal; sin contenido no hay secciones", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, slug, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const origSettings = (hotel!.settings ?? {}) as Record<string, unknown>;

    let bookingId: string | null = null;
    let guestId: string | null = null;
    try {
      const { data: guest, error: guestError } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Portal Contenido",
          email: `qa-portal-${Date.now()}@demo.local`,
        })
        .select("id")
        .single();
      if (guestError) throw new Error(`No se pudo crear el huésped QA: ${guestError.message}`);
      guestId = guest!.id as string;

      const { data: booking, error: bookingError } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-PORTAL-${Date.now()}`,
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
      if (bookingError) throw new Error(`No se pudo crear la reserva QA: ${bookingError.message}`);
      bookingId = booking!.id as string;
      const stay = `/h/${slug}/mi-estadia/${booking!.checkin_token}`;

      // Contenido del hotel sembrado en settings (la migración 0129 todavía no
      // está aplicada en este entorno; el guardado por UI se prueba en DB local).
      await db
        .from("hotels")
        .update({
          settings: {
            ...origSettings,
            guest_info_es: "QA Info: desayuno de 8 a 10 en el quincho.",
            guest_info_en: "QA Info EN: breakfast from 8 to 10am.",
            guest_rules_es: "QA Rules: sin fumar adentro.",
            guest_checkin_time: "15:00",
            guest_checkout_time: "11:00",
          },
        })
        .eq("id", hotelId);

      // Español + captura celular.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(stay);
      await expect(page.getByRole("heading", { name: "Información para huéspedes" })).toBeVisible();
      await expect(page.getByText(/QA Info: desayuno/)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Reglas del hotel" })).toBeVisible();
      await expect(page.getByText(/QA Rules: sin fumar/)).toBeVisible();
      await expect(page.getByText(/15:00/)).toBeVisible();
      await expect(page.getByText(/11:00/)).toBeVisible();
      await mkdir(CAPTURAS, { recursive: true });
      await page.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-390.png` });

      // Escritorio.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(page.getByText(/QA Info: desayuno/)).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-1440.png` });

      // Inglés cargado para la info; las reglas caen al español si falta el inglés.
      await page.context().addCookies([{ name: "lang", value: "en", url: "http://localhost:3100/" }]);
      await page.reload();
      await expect(page.getByRole("heading", { name: "Guest information" })).toBeVisible();
      await expect(page.getByText(/QA Info EN: breakfast/)).toBeVisible();
      await expect(page.getByRole("heading", { name: "House rules" })).toBeVisible();
      await expect(page.getByText(/QA Rules: sin fumar/)).toBeVisible();
      await page.context().addCookies([{ name: "lang", value: "es", url: "http://localhost:3100/" }]);

      // Sin contenido cargado, las secciones no aparecen (ni títulos vacíos).
      const limpio = { ...origSettings };
      for (const k of [
        "guest_info_es",
        "guest_info_en",
        "guest_rules_es",
        "guest_rules_en",
        "guest_checkin_time",
        "guest_checkout_time",
      ]) {
        delete limpio[k];
      }
      await db.from("hotels").update({ settings: limpio }).eq("id", hotelId);
      await page.goto(stay);
      await expect(page.getByRole("heading", { name: "Información para huéspedes" })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Reglas del hotel" })).toHaveCount(0);
      await expect(page.getByText(/QA Info/)).toHaveCount(0);

      // La pantalla de Configuración muestra los campos cargados (guardado vía UI
      // requiere la migración 0129 aplicada en este entorno; ver WORKLOG 8.229).
      await db
        .from("hotels")
        .update({
          settings: {
            ...limpio,
            guest_info_es: "QA Info: desayuno de 8 a 10 en el quincho.",
            guest_checkin_time: "15:00",
          },
        })
        .eq("id", hotelId);
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/settings?tab=checkin`);
      await expect(page.getByRole("heading", { name: "Información para huéspedes" })).toBeVisible();
      await expect(page.getByLabel("Información para huéspedes (español)")).toHaveValue(
        "QA Info: desayuno de 8 a 10 en el quincho.",
      );
      await expect(page.getByLabel("Horario de ingreso")).toHaveValue("15:00");
    } finally {
      if (bookingId) {
        await db.from("booking_charges").delete().eq("booking_id", bookingId);
        await db.from("booking_rooms").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
