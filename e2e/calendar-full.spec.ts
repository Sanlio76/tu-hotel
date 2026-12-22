import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function shift(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return date.toISOString().slice(0, 10);
}

test.describe("calendario en pestaña nueva (D-200, H27)", () => {
  test("pantalla completa con navegación por flechas y fecha, y refresco que respeta lo que se está usando", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();

    await login(page, DEMO.owner.email, DEMO.owner.password);

    // Desde el panel: botón que abre la pestaña nueva.
    await page.goto(`/dashboard/${hotel!.id}/calendar`);
    const open = page.getByRole("link", { name: "Abrir en pestaña nueva" });
    await expect(open).toHaveAttribute("target", "_blank");
    await expect(open).toHaveAttribute("href", `/dashboard/${hotel!.id}/calendar/completo`);

    // Reloj simulado para probar el refresco de 1 minuto sin esperarlo.
    await page.clock.install();
    await page.goto(`/dashboard/${hotel!.id}/calendar/completo`);

    // Sin menú del panel; grilla y navegación por flechas/botón de fecha a la vista.
    await expect(page.getByRole("link", { name: "Volver al panel" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navegación de días" })).toBeVisible();
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Habitación" })).toBeVisible();
    await expect(page.locator("thead th[data-col]")).toHaveCount(30);

    const goto = page.getByLabel("Ir a fecha");
    const today = await goto.inputValue();

    // Las flechas avanzan/retroceden el rango visible (30 días por defecto en pantalla completa).
    await page.getByRole("link", { name: "Siguiente" }).click();
    await expect(page).toHaveURL(new RegExp(`start=${shift(today, 30)}`));
    await expect(goto).toHaveValue(shift(today, 30));

    await page.getByRole("link", { name: "Anterior" }).click();
    await expect(goto).toHaveValue(today);

    await page.getByRole("link", { name: "Hoy" }).click();
    await expect(goto).toHaveValue(today);

    // El botón de fecha despliega el campo para saltar a un día concreto.
    await page.locator("summary").first().click();
    await goto.fill(shift(today, 40));
    await page.getByRole("button", { name: "Ir", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`start=${shift(today, 40)}`));
    await expect(goto).toHaveValue(shift(today, 40));

    await page.getByRole("link", { name: "7 días", exact: true }).click();
    await expect(page.locator("thead th[data-col]")).toHaveCount(7);

    // Con un campo en uso no se refresca...
    const status = page.getByText(/Se actualiza sola cada minuto/);
    await expect(status).not.toContainText("última");
    await page.locator("summary").first().click();
    await goto.focus();
    await page.clock.fastForward(65_000);
    await expect(status).not.toContainText("última");

    // ...y al soltarlo y cerrar el desplegable de fecha, sí (sin recargar la
    // página): un <details> abierto también cuenta como «en uso».
    await page.locator("summary").first().click();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.evaluate(() => {
      (window as unknown as { __sinRecarga: boolean }).__sinRecarga = true;
    });
    await page.clock.fastForward(6_000);
    await expect(status).toContainText("última");
    expect(
      await page.evaluate(() => (window as unknown as { __sinRecarga?: boolean }).__sinRecarga),
    ).toBe(true);
  });
});
