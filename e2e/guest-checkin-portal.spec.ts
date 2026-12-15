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

test.describe("Mi estadía: check-in dentro del portal (Paquete 24, Paso 4)", () => {
  test("ruta vieja lleva al portal; cargar datos muestra el QR en español e inglés", async ({ page }) => {
    test.setTimeout(150_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, slug")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const stamp = Date.now();

    let guestId: string | null = null;
    let bookingId: string | null = null;
    try {
      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: `QA Checkin Portal ${stamp}`,
          email: `qa-checkin-portal-${stamp}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-CHKP-${stamp}`,
          guest_id: guestId,
          check_in: "2044-03-10",
          check_out: "2044-03-12",
          adults: 1,
          children: 0,
          origin: "web",
          // Pase habilitado por «paga en el hotel» (dato de prueba, vía panel en checkin-pass).
          pay_at_hotel: true,
          status: "confirmed",
          total_cents: 100000,
          deposit_cents: 30000,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;
      const token = booking!.checkin_token as string;
      const stay = `/h/${slug}/mi-estadia/${token}`;

      await mkdir(CAPTURAS, { recursive: true });

      // La ruta vieja redirige al portal, a la sección de check-in.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/h/${slug}/checkin/${token}`);
      await expect(page).toHaveURL(new RegExp(`/mi-estadia/${token}`));
      await expect(page.getByRole("heading", { name: "Check-in" })).toBeVisible();
      await expect(page.getByTestId("pass-qr")).toHaveCount(0);

      // Cargar los datos de la persona y guardar: aparece el QR.
      await page.fill('input[name="guestName1"]', `QA Checkin Portal ${stamp}`);
      const doc = page.locator('input[name="documentNumber1"]');
      if (await doc.isVisible()) await doc.fill("30111222");
      await page.getByRole("button", { name: "Guardar datos" }).click();
      await expect(page.getByText(/Datos guardados/)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("pass-qr")).toBeVisible();
      const seccion = page.locator("#checkin");
      await seccion.scrollIntoViewIfNeeded();
      await seccion.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-checkin-390.png` });

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(page.getByTestId("pass-qr")).toBeVisible();
      await seccion.scrollIntoViewIfNeeded();
      await seccion.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-checkin-1440.png` });

      // Volver a entrar al portal (sin la ruta vieja): el QR sigue ahí.
      await page.goto(stay);
      await expect(page.getByTestId("pass-qr")).toBeVisible();

      // En inglés: mismos datos y QR, con los textos en inglés.
      await page.context().addCookies([{ name: "lang", value: "en", url: "http://localhost:3100/" }]);
      await page.reload();
      await expect(page.getByText("Your check-in QR")).toBeVisible();
      await expect(page.getByRole("button", { name: "Save as PDF" })).toBeVisible();
      await expect(page.getByTestId("pass-qr")).toBeVisible();
    } finally {
      if (bookingId) {
        await db.from("booking_guests").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
    }
  });
});
