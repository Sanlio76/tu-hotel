import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

test.describe("asistente de primer ingreso (D-191)", () => {
  test("pendiente: aviso, entrada al asistente, sin reservas web; con los 4 pasos se habilita", async ({ page }) => {
    test.setTimeout(120_000);
    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, name, timezone, contact, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const original = { name: hotel!.name, timezone: hotel!.timezone, contact: hotel!.contact, settings: hotel!.settings };
    const { data: category } = await admin
      .from("room_categories")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .limit(1)
      .single();

    // El demo simula ser un hotel recién creado: la marca se quita al final.
    // Sin PIN configurado, como un hotel nuevo (el asistente lo sugiere marcado).
    const { pos_charge_requires_pin: _pin, ...sinPin } = original.settings as Record<string, unknown>;
    void _pin;
    await admin
      .from("hotels")
      .update({ settings: { ...sinPin, onboarding: { required: true } } })
      .eq("id", hotelId);

    try {
      // Sin terminar, el servidor no acepta reservas web.
      const blocked = await admin.rpc("create_web_booking_server", {
        p_hotel_id: hotelId,
        p_check_in: "2045-01-10",
        p_check_out: "2045-01-11",
        p_category_id: category!.id,
        p_rooms: 1,
        p_guest_name: "QA Asistente",
        p_guest_email: "qa-asistente@demo.local",
        p_guest_phone: "",
        p_ip: null,
      });
      expect(blocked.error?.message ?? "").toContain("todavía no recibe reservas web");

      // El primer ingreso lleva al asistente.
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto("/dashboard");
      await expect(page).toHaveURL(new RegExp(`/dashboard/${hotelId}/inicio`), { timeout: 30_000 });
      await expect(page.getByRole("heading", { name: "Configuración inicial" })).toBeVisible();

      // Pausar: el aviso queda en el panel.
      await page.getByRole("link", { name: "Seguir después" }).click();
      await expect(page.getByTestId("onboarding-banner")).toContainText("faltan 4 de 4 pasos");
      await page.getByTestId("onboarding-banner").getByRole("link", { name: "Continuar" }).click();

      // Paso 1.
      await expect(page.getByRole("heading", { name: "1. Datos, contacto y zona horaria" })).toBeVisible();
      await page.fill('input[name="contactEmail"]', "reservas-asistente@demo.local");
      await page.getByRole("button", { name: "Guardar y seguir" }).click();
      // Paso 2: el demo ya tiene habitaciones con precio.
      await expect(page.getByRole("heading", { name: "2. Habitaciones y precios" })).toBeVisible();
      await page.getByRole("button", { name: "Listo, seguir" }).click();
      // Paso 3.
      await expect(page.getByRole("heading", { name: "3. Reservas web: seña y vencimiento" })).toBeVisible();
      await page.getByRole("button", { name: "Guardar y seguir" }).click();
      // Paso 4: PIN sugerido.
      await expect(page.getByRole("heading", { name: "4. Cargos a la habitación" })).toBeVisible();
      await expect(page.locator('input[name="requiresPin"]')).toBeChecked();
      await page.getByRole("button", { name: "Guardar y terminar" }).click();

      await expect(page).toHaveURL(new RegExp(`/dashboard/${hotelId}/calendar`), { timeout: 30_000 });
      await expect(page.getByTestId("onboarding-banner")).toHaveCount(0);

      const { data: after } = await admin.from("hotels").select("settings").eq("id", hotelId).single();
      const onboarding = (after!.settings as { onboarding?: { completed_at?: string } }).onboarding;
      expect(onboarding?.completed_at).toBeTruthy();
    } finally {
      await admin.from("hotels").update(original).eq("id", hotelId);
    }
  });
});
