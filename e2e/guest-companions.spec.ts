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

test.describe("Mi estadía: enlaces para acompañantes (Paquete 26, M6)", () => {
  test("crear, abrir como acompañante (sin PIN ni check-in, QR sí), tope y revocar", async ({ page }) => {
    test.setTimeout(180_000);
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
      await db
        .from("hotels")
        .update({ settings: { ...origSettings, guest_companions_max: 2 } })
        .eq("id", hotelId);

      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Acompañantes Titular",
          email: `qa-acomp-${Date.now()}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-ACOMP-${Date.now()}`,
          guest_id: guestId,
          check_in: isoPlus(0),
          check_out: isoPlus(2),
          adults: 2,
          children: 0,
          status: "checked_in",
          pay_at_hotel: true,
          checkin_completed_at: new Date().toISOString(),
          total_cents: 100000,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;
      const titularToken = booking!.checkin_token as string;
      await db.from("booking_guests").insert({
        hotel_id: hotelId,
        booking_id: bookingId,
        position: 1,
        full_name: "QA Acompañantes Titular",
      });
      // PIN pendiente para el titular (la primera emisión lo deja así desde la 0131).
      await db
        .from("bookings")
        .update({ charge_pin_pending: "482916", charge_pin_pending_at: new Date().toISOString() })
        .eq("id", bookingId);

      await mkdir(CAPTURAS, { recursive: true });
      const stay = `/h/${slug}/mi-estadia/${titularToken}`;

      // Titular: crea el primer enlace con nombre.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(stay);
      await expect(page.getByTestId("companions-share")).toBeVisible();
      await expect(page.getByText(/no tu PIN/)).toBeVisible();
      await page.getByPlaceholder("Nombre opcional (ej. Mamá)").fill("Mamá QA");
      await page.getByRole("button", { name: "Crear enlace" }).click();
      const itemMama = page.locator("li", { hasText: "Mamá QA" });
      await expect(itemMama).toBeVisible({ timeout: 20_000 });
      const urlMama = (await itemMama.textContent())?.match(/\/h\/[^/\s]+\/mi-estadia\/[0-9a-f]{64}/)?.[0];
      expect(urlMama).toBeTruthy();

      // Acompañante (390 y 1440): franja, sin PIN ni formulario, con el QR.
      await page.goto(urlMama!);
      await expect(page.getByTestId("companion-banner")).toContainText(/acompañante de Mamá QA/);
      await expect(page.getByTestId("stay-pin")).toHaveCount(0);
      await expect(page.getByTestId("stay-pin-value")).toHaveCount(0);
      await expect(page.locator('input[name="guestName1"]')).toHaveCount(0);
      await expect(page.getByTestId("pass-qr")).toBeVisible();
      await expect(page.getByTestId("companions-share")).toHaveCount(0);
      await page.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-acompanantes-390.png` });

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(page.getByTestId("companion-banner")).toBeVisible();
      await expect(page.getByTestId("pass-qr")).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-acompanantes-1440.png` });

      // Tope (2): el tercero no se crea.
      await page.goto(stay);
      await page.getByRole("button", { name: "Crear enlace" }).click();
      await expect(page.locator("li", { hasText: "Vence" })).toHaveCount(2, { timeout: 20_000 });
      await page.getByRole("button", { name: "Crear enlace" }).click();
      await expect(page.getByTestId("companions-error")).toContainText(/Tope de enlaces/);

      // Revocar el primero: su enlace deja de entrar (404).
      await page.locator("li", { hasText: "Mamá QA" }).getByRole("button", { name: "Revocar" }).click();
      await expect(page.locator("li", { hasText: "Mamá QA" })).toHaveCount(0, { timeout: 20_000 });
      await page.goto(urlMama!);
      await expect(page.getByText(/404/)).toBeVisible();
    } finally {
      if (bookingId) {
        await db.from("guest_portal_companions").delete().eq("booking_id", bookingId);
        await db.from("booking_guests").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
