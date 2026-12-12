import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const EDITOR_EMAIL =
  process.env.E2E_EDITOR_EMAIL ?? "e2e-editor@lagiraldilla.local";
const EDITOR_PASSWORD =
  process.env.E2E_EDITOR_PASSWORD ?? process.env.E2E_HOTEL_ADMIN_PASSWORD ?? "";

async function loginAsEditor(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.fill("#email", EDITOR_EMAIL);
  await page.fill("#password", EDITOR_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("agenda: portal del editor (Parte A)", () => {
  test("el editor inicia sesión en su portal y no entra al panel de hoteles ni al global", async ({
    page,
  }) => {
    test.skip(!EDITOR_PASSWORD, "falta E2E_EDITOR_PASSWORD");

    await loginAsEditor(page);
    await expect(page).toHaveURL(/\/editor\/eventos/, { timeout: 30000 });
    // Barra del portal: logo tuhotel (D-172) + «Agenda».
    const banner = page.getByRole("banner");
    await expect(banner.getByRole("img", { name: "tuhotel" })).toBeVisible();
    await expect(banner.getByText("Agenda", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mis eventos" })).toBeVisible();

    // /dashboard y /admin dan 404 para un editor.
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: "Página no encontrada" }),
    ).toBeVisible({ timeout: 30000 });

    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "Página no encontrada" }),
    ).toBeVisible({ timeout: 30000 });
  });
});
