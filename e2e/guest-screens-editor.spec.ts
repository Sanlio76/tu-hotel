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

/**
 * Etapa 2 (correcciones del PR #300): en el editor, elegir Reservar, cambiar
 * el título de Habitaciones y la zona de la foto, ver el cambio en la vista
 * previa (iframe), deshacer ambos y dejar el borrador del demo como estaba.
 */
test.describe("editor: pantallas del huésped (Etapa 2)", () => {
  test("elegir Reservar, editar título y zona, ver en la previa y deshacer", async ({ page }) => {
    test.setTimeout(180_000);
    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const { data: contentRow } = await admin
      .from("website_content")
      .select("draft")
      .eq("hotel_id", hotelId)
      .single();
    const originalDraft = contentRow!.draft;

    try {
      const { enrolledMfa } = await login(page, DEMO.owner.email, DEMO.owner.password);
      expect(enrolledMfa).toBe(false);
      await page.goto(`/dashboard/${hotelId}/website`);
      await page.waitForTimeout(4000);

      await page.getByRole("button", { name: "Páginas" }).click();
      await page.waitForTimeout(1500);

      const railSection = page.locator('section[aria-label="Pantallas del huésped"]');
      await railSection.scrollIntoViewIfNeeded().catch(() => undefined);

      // Sin estilo elegido, el selector ofrece elegirlo ahí mismo.
      const chooseStyle = railSection.getByRole("button", { name: "Elegir estilo de pantalla" });
      if (await chooseStyle.isVisible().catch(() => false)) {
        await chooseStyle.click();
        await page.getByLabel("Estilo de las pantallas").selectOption("galeria");
        await page.getByRole("button", { name: "Cerrar" }).click();
        await page.waitForTimeout(2500);
      }

      await railSection.getByRole("tab", { name: "Reservar" }).click();
      await page.waitForTimeout(1500);

      const frame = page.frameLocator('iframe[title="Vista previa de la pantalla del huésped"]');
      await expect(frame.locator("body")).toContainText("Habitación ejemplo", { timeout: 30_000 });
      // Barra de pasos: Reservar empieza en el paso 1.
      await expect(frame.locator(".guest-galeria-steps span[data-active]")).toHaveCount(1, {
        timeout: 15_000,
      });

      // Parte Habitaciones → título nuevo letra por letra (un solo paso de
      // deshacer para todo el tipeo), visible en la previa (iframe).
      await railSection.locator('li[aria-label^="Habitaciones"]').click();
      await page.getByLabel("Título (español)").pressSequentially("Elegí tu habitación");
      await expect(frame.locator("body")).toContainText("Elegí tu habitación", { timeout: 15_000 });

      // Parte Portada → zona abajo, visible en la previa.
      await railSection.locator('li[aria-label^="Portada"]').click();
      await page.getByLabel("Zona visible de la foto").selectOption("bottom");
      const heroPosition = await frame
        .locator('[data-guest-part="hero"] img')
        .evaluate((el) => getComputedStyle(el).objectPosition);
      expect(heroPosition).toBe("50% 100%");

      // Deshacer dos veces: primero la zona (el título sigue), después el
      // tipeo completo (un solo paso para todas las letras).
      await page.getByRole("button", { name: "Deshacer" }).click();
      await page.waitForTimeout(1500);
      const heroPositionAfterUndo = await frame
        .locator('[data-guest-part="hero"] img')
        .evaluate((el) => getComputedStyle(el).objectPosition);
      expect(heroPositionAfterUndo).toBe("50% 50%");
      await expect(frame.locator("body")).toContainText("Elegí tu habitación");

      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect(frame.locator("body")).not.toContainText("Elegí tu habitación", {
        timeout: 15_000,
      });

      // Confirmación: la barra de pasos se reinicia y muestra el paso 4.
      await railSection.getByRole("tab", { name: "Confirmación" }).click();
      await expect(frame.locator(".guest-galeria-steps span[data-active]")).toHaveCount(4, {
        timeout: 15_000,
      });
    } finally {
      // Cerrar la página antes de restaurar: si el editor sigue abierto, su
      // guardado automático puede volver a escribir el borrador ya restaurado.
      // La espera es de Node (la página ya está cerrada) y la restauración se
      // verifica leyendo el borrador resultante.
      await page.close().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const { error: restoreError } = await admin
        .from("website_content")
        .update({ draft: originalDraft })
        .eq("hotel_id", hotelId);
      expect(restoreError).toBeNull();
      const { data: restored } = await admin
        .from("website_content")
        .select("draft")
        .eq("hotel_id", hotelId)
        .single();
      expect(restored?.draft).toEqual(originalDraft);
    }
  });
});
