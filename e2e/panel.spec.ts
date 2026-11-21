import { expect, test } from "@playwright/test";

import { DEMO, login } from "./helpers";

test.describe("panel", () => {
  test("la dueña recorre los módulos por la barra lateral", async ({ page }) => {
    await login(page, DEMO.duenia.email, DEMO.duenia.password);

    // Con un solo hotel, entramos directo al calendario.
    await expect(page.getByRole("heading", { name: "Calendario" })).toBeVisible();

    await page.getByRole("link", { name: "Reservas" }).click();
    await expect(page.getByRole("heading", { name: "Reservas" })).toBeVisible();

    await page.getByRole("link", { name: "Reportes" }).click();
    await expect(page.getByRole("heading", { name: "Reportes" })).toBeVisible();

    await page.getByRole("link", { name: "Configuración" }).click();
    await expect(
      page.getByRole("heading", { name: /Reglas de estadía/ }),
    ).toBeVisible();
  });

  test("la recepción no ve la configuración en la barra lateral", async ({ page }) => {
    await login(page, DEMO.recepcion.email, DEMO.recepcion.password);
    await expect(page.getByRole("heading", { name: "Calendario" })).toBeVisible();

    // La recepción no tiene settings.view: no aparece en la barra lateral.
    await expect(page.getByRole("link", { name: "Configuración" })).toHaveCount(0);
  });
});
