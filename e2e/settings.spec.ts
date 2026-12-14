import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

test.describe("configuración: títulos, pestañas y opciones avanzadas (Paquete 20, Fase C)", () => {
  let restore: { hotelId: string; settings: unknown } | null = null;

  // Limpieza aparte: la configuración del hotel demo vuelve a como estaba.
  test.afterEach(async () => {
    if (!restore) return;
    await admin().from("hotels").update({ settings: restore.settings }).eq("id", restore.hotelId);
    restore = null;
  });

  test("guardar dentro de «Opciones avanzadas» vuelve a la misma pestaña", async ({ page }) => {
    test.setTimeout(90_000);
    const { data: hotel } = await admin()
      .from("hotels")
      .select("id, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    restore = { hotelId, settings: hotel!.settings };

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/settings`);
    await expect(page.getByRole("heading", { level: 1, name: "Configuración" })).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Configuración" });
    await expect(tabs.getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "Plan del servicio" })).toBeVisible();

    // Reservas: las reglas por tipo de habitación van plegadas.
    await tabs.getByRole("link", { name: "Reservas y estadías" }).click();
    await expect(page.getByRole("heading", { name: "Reglas generales del hotel" })).toBeVisible();
    const perType = page.getByText("Reglas por tipo de habitación");
    await expect(perType).toBeVisible();
    await expect(page.getByText("Para que un tipo de habitación tenga reglas distintas")).toBeHidden();
    await perType.click();
    await expect(page.getByText("Para que un tipo de habitación tenga reglas distintas")).toBeVisible();

    // Cobros: el umbral de anulación está en «Opciones avanzadas»; al guardar, se queda en Cobros.
    await tabs.getByRole("link", { name: "Cobros" }).click();
    await expect(page.getByRole("heading", { name: "Cobros (Mercado Pago)" })).toBeVisible();
    // La clave del webhook es obligatoria para el modo real (E.148, Fase 0).
    await expect(page.getByLabel("Clave secreta del webhook (obligatoria para cobrar en modo real)")).toBeVisible();
    const threshold = page.getByLabel("Desde este monto, anular un cargo lo hace un encargado ($)");
    await expect(threshold).toBeHidden();
    await page.getByText("Consumos a la habitación, check-out, anulaciones y ticket").click();
    await threshold.fill("4321");
    await page.getByRole("button", { name: "Guardar umbral" }).click();
    await expect(page.getByText("Umbral de anulación de cargos guardado")).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/tab=cobros/);
    await expect(tabs.getByRole("link", { name: "Cobros" })).toHaveAttribute("aria-current", "page");
    await page.getByText("Consumos a la habitación, check-out, anulaciones y ticket").click();
    await expect(threshold).toHaveValue("4321");

    // Check-in y portal: el portal del huésped pasó a esta pestaña.
    await tabs.getByRole("link", { name: "Check-in y portal" }).click();
    await expect(page.getByRole("heading", { name: "Check-in del huésped" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Portal del huésped y reseñas" })).toBeVisible();
  });
});
