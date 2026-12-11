import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { PLATFORM_ADMIN, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

test.describe("auditoría global", () => {
  test("la pantalla carga con filtros y registros", async ({ page }) => {
    test.skip(
      !PLATFORM_ADMIN.password,
      "Definí E2E_PLATFORM_ADMIN_PASSWORD o E2E_HOTEL_ADMIN_PASSWORD para probar /admin.",
    );

    await login(page, PLATFORM_ADMIN.email, PLATFORM_ADMIN.password);
    await page.goto("/admin/auditoria");

    await expect(
      page.getByRole("heading", { name: "Auditoría", exact: true }),
    ).toBeVisible({ timeout: 30000 });
    await expect(page.getByLabel("Hotel", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Actor (email)")).toBeVisible();
    // Hay registros en staging (acciones del sistema); no es una página de error.
    await expect(page.getByText("Algo salió mal")).toBeHidden();
    await expect(page.locator("li").first()).toBeVisible();
  });
});
