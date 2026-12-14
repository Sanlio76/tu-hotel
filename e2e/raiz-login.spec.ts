import { expect, test } from "@playwright/test";

import { DEMO, login } from "./helpers";

test.describe("raíz de la plataforma", () => {
  test("entrar a / termina en /login y, al iniciar sesión, sigue al panel", async ({ page }) => {
    test.setTimeout(60_000);

    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await expect(page).toHaveURL(/\/dashboard(\/|$)/);
  });
});
