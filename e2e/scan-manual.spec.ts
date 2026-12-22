import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

test.describe("escaneo con celular: respaldo manual (H22)", () => {
  test("sin cámara, el código escrito a mano llega a la PC y abre la reserva", async ({ page, context }) => {
    test.setTimeout(90_000);
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;
    const code = `QA-SCAN-${Date.now()}`;
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const { data: guest } = await admin
      .from("guests")
      .insert({ hotel_id: hotelId, full_name: "QA Escaneo Manual" })
      .select("id")
      .single();
    const { data: booking } = await admin
      .from("bookings")
      .insert({
        hotel_id: hotelId,
        code,
        guest_id: guest!.id,
        check_in: iso(today),
        check_out: iso(tomorrow),
        status: "confirmed",
        total_cents: 100000,
        adults: 1,
        children: 0,
      })
      .select("id")
      .single();

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(`/dashboard/${hotelId}/reception`);
      await page.getByRole("button", { name: "Escanear con celular" }).click();
      await expect(page.getByAltText("QR para escanear con el celular")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText("Escaneá con el celular", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Copiar enlace" }).click();
      await expect(page.getByRole("button", { name: "¡Copiado!" })).toBeVisible();
      const sessionUrl = (await page.evaluate(() => navigator.clipboard.readText())).trim();
      expect(sessionUrl).toMatch(/\/reception\/escanear\/[0-9a-f-]{36}$/);

      // «Celular»: otra pestaña con la misma sesión iniciada; escribe el código en minúsculas.
      const phone = await context.newPage();
      await phone.setViewportSize({ width: 390, height: 844 });
      await phone.goto(new URL(sessionUrl).pathname);
      await phone.getByLabel("Código de la reserva").fill(code.toLowerCase());
      await phone.getByRole("button", { name: "Enviar a la computadora" }).click();
      await expect(phone.getByText("Enviado a la computadora", { exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(phone.getByText(`La reserva ${code} ya está abierta en Recepción.`)).toBeVisible();
      await phone.close();

      // La PC abre la reserva sola.
      await expect(page).toHaveURL(new RegExp(`code=${code}`), { timeout: 30_000 });
    } finally {
      await admin.from("reception_scan_sessions").delete().eq("hotel_id", hotelId).eq("scanned_code", code);
      if (booking) await admin.from("bookings").delete().eq("id", booking.id);
      if (guest) await admin.from("guests").delete().eq("id", guest.id);
    }
  });
});
