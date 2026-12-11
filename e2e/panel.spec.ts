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

  test("PWA: manifest instalable, íconos y service worker sin cachear datos", async ({
    request,
  }) => {
    const manifestRes = await request.get("/manifest.webmanifest");
    expect(manifestRes.ok()).toBe(true);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe("tuhotel");
    expect(manifest.start_url).toBe("/dashboard");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#134e48");
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(
      expect.arrayContaining(["192x192", "512x512"]),
    );

    const iconRes = await request.get("/icons/icon-192.png");
    expect(iconRes.ok()).toBe(true);
    expect(iconRes.headers()["content-type"]).toContain("image/png");

    const swRes = await request.get("/sw.js");
    expect(swRes.ok()).toBe(true);
    const sw = await swRes.text();
    expect(sw).toContain("/offline");
    expect(sw).not.toContain("/api/");

    const pageRes = await request.get("/login");
    const csp = pageRes.headers()["content-security-policy"] ?? "";
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(pageRes.headers()["permissions-policy"] ?? "").toContain("camera=(self)");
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
