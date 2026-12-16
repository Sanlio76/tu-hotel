import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/**
 * M2: crear una habitación con doble clic no duplica ni muestra el error crudo.
 * La primera entrega se demora a propósito (interceptando la server action)
 * para poder observar el botón deshabilitado mientras procesa; la segunda
 * entrega, con el mismo código, debe responder el aviso claro de unicidad.
 */
test.describe("Alojamiento: crear habitación y doble envío (M2)", () => {
  test("el botón se deshabilita al enviar y repetir el código avisa sin error crudo", async ({ page }) => {
    test.skip(!DEMO.owner.password, "falta E2E_HOTEL_ADMIN_PASSWORD");
    test.setTimeout(120_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const code = `QA${String(Date.now()).slice(-6)}`;
    await admin.from("rooms").delete().eq("hotel_id", hotelId).eq("code", code);

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);

      // M2.1: texto oscuro explícito (nunca blanco sobre blanco) y esquema claro.
      const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
      expect(scheme).toContain("light");
      const searchTrigger = page.getByRole("button", { name: "Buscar (Ctrl+K)" });
      await expect(searchTrigger).toBeVisible();
      const globalInput = page.getByRole("textbox", { name: "Buscar en el hotel" });
      // Reintentar el clic hasta hidratar: antes de la hidratación el botón no responde.
      await expect
        .poll(
          async () => {
            if (await globalInput.isVisible().catch(() => false)) return true;
            await searchTrigger.click().catch(() => {});
            return globalInput.isVisible().catch(() => false);
          },
          { timeout: 15_000 },
        )
        .toBe(true);
      const globalColor = await globalInput.evaluate((el) => getComputedStyle(el).color);
      expect(globalColor).not.toBe("rgb(255, 255, 255)");
      await page.keyboard.press("Escape");
      await expect(globalInput).toHaveCount(0);

      await page.getByRole("link", { name: "+ Nueva habitación" }).click();
      const panel = page.getByRole("dialog", { name: "Nueva habitación" });
      await expect(panel).toBeVisible();
      const typePicker = panel.getByRole("combobox", { name: "Tipo de la habitación nueva" });
      const pickerColor = await typePicker.evaluate((el) => getComputedStyle(el).color);
      expect(pickerColor).not.toBe("rgb(255, 255, 255)");

      await panel.getByLabel("Código o nombre").fill(code);
      // Demorar solo la server action de esta entrega para ver el estado pending.
      await page.route("**/*", async (route) => {
        if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
          await new Promise((resolve) => setTimeout(resolve, 2_500));
        }
        await route.continue();
      });
      const createButton = panel.getByRole("button", { name: "Crear habitación" });
      await createButton.click();
      await expect(createButton).toBeDisabled({ timeout: 5_000 });
      await expect(page.getByText("Habitación creada")).toBeVisible({ timeout: 20_000 });
      await page.unrouteAll();

      const { count } = await admin
        .from("rooms")
        .select("id", { count: "exact", head: true })
        .eq("hotel_id", hotelId)
        .eq("code", code);
      expect(count).toBe(1);

      // Segunda entrega con el mismo código: aviso claro, sin 23505 ni texto de la base.
      await page.getByRole("link", { name: "+ Nueva habitación" }).click();
      const panel2 = page.getByRole("dialog", { name: "Nueva habitación" });
      await panel2.getByLabel("Código o nombre").fill(code);
      await panel2.getByRole("button", { name: "Crear habitación" }).click();
      await expect(page.getByText(`La habitación ${code} ya estaba creada.`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(/23505|duplicate key/i)).toHaveCount(0);

      const { count: countAfter } = await admin
        .from("rooms")
        .select("id", { count: "exact", head: true })
        .eq("hotel_id", hotelId)
        .eq("code", code);
      expect(countAfter).toBe(1);
    } finally {
      await admin.from("rooms").delete().eq("hotel_id", hotelId).eq("code", code);
    }
  });
});
