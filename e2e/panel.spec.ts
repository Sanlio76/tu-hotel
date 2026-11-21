import { expect, test } from "@playwright/test";

import { DEMO, login } from "./helpers";

test.describe("panel", () => {
  test("la dueña recorre los módulos principales", async ({ page }) => {
    await login(page, DEMO.duenia.email, DEMO.duenia.password);
    await expect(page.getByText("Hotel Demo Giraldilla")).toBeVisible();

    await page.getByRole("link", { name: "Reservas" }).click();
    await expect(page.getByRole("heading", { name: "Reservas" })).toBeVisible();

    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Reportes" }).click();
    await expect(page.getByRole("heading", { name: "Reportes" })).toBeVisible();

    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Configuración" }).click();
    await expect(
      page.getByRole("heading", { name: /Reglas de estadía/ }),
    ).toBeVisible();
  });

  test("la recepción no ve la configuración", async ({ page }) => {
    await login(page, DEMO.recepcion.email, DEMO.recepcion.password);
    await expect(page.getByText("Hotel Demo Giraldilla")).toBeVisible();

    // La recepción no tiene settings.view: no aparece el enlace.
    await expect(page.getByRole("link", { name: "Configuración" })).toHaveCount(0);
  });
});
