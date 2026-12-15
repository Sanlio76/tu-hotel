import { expect, test } from "@playwright/test";

import { DEMO, login } from "./helpers";

test.describe("raíz de la plataforma", () => {
  test("entrar a / termina en /login y, al iniciar sesión, sigue al panel", async ({ page }) => {
    test.setTimeout(60_000);

    // Celular (390 px): sin panel izquierdo, logo arriba.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    await expect(page.getByText("Todo tu hotel, en un solo lugar.")).toBeHidden();
    await expect(page.getByRole("img", { name: "tuhotel" })).toBeVisible();
    await expect(
      page.getByText(/¿Olvidaste tu contraseña\? Pedile a quien administra tu hotel/),
    ).toBeVisible();

    // Mostrar/ocultar contraseña dentro del campo.
    await page.fill("#password", "una-clave-de-prueba");
    await page.getByRole("button", { name: "Mostrar contraseña" }).click();
    await expect(page.locator("#password")).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Ocultar contraseña" }).click();
    await expect(page.locator("#password")).toHaveAttribute("type", "password");

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await expect(page).toHaveURL(/\/dashboard(\/|$)/);
  });
});
