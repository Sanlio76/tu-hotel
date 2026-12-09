import { expect, test } from "@playwright/test";

import { DEMO, login } from "./helpers";

test.describe("panel", () => {
  test("la dueña recorre los módulos por la barra lateral", async ({ page }) => {
    const { enrolledMfa } = await login(
      page,
      DEMO.owner.email,
      DEMO.owner.password,
    );
    // D-080: el requerimiento está desactivado; la dueña entra sin activar 2FA.
    expect(enrolledMfa).toBe(false);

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
    test.skip(
      !DEMO.reception,
      "Definí E2E_RECEPTION_EMAIL/E2E_RECEPTION_PASSWORD para probar el rol de recepción.",
    );
    const reception = DEMO.reception!;

    const { enrolledMfa } = await login(
      page,
      reception.email,
      reception.password,
    );
    // La recepción no es administradora: no se le exige 2FA.
    expect(enrolledMfa).toBe(false);
    await expect(page.getByRole("heading", { name: "Calendario" })).toBeVisible();

    // La recepción no tiene settings.view: no aparece en la barra lateral.
    await expect(page.getByRole("link", { name: "Configuración" })).toHaveCount(0);
  });
});
