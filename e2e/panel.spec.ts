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
      page.getByRole("heading", { level: 1, name: "Configuración" }),
    ).toBeVisible();
  });

  test("identidad tuhotel: favicon, ícono SVG e íconos del manifest responden", async ({
    request,
  }) => {
    const favicon = await request.get("/favicon.ico");
    expect(favicon.ok()).toBe(true);
    const iconSvg = await request.get("/icon.svg");
    expect(iconSvg.ok()).toBe(true);
    expect(iconSvg.headers()["content-type"]).toContain("image/svg+xml");

    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.background_color).toBe("#f6f3ec");
    const maskable = manifest.icons.find(
      (i: { purpose?: string }) => i.purpose === "maskable",
    );
    expect(maskable?.src).toBe("/icons/icon-maskable-512.png");
    for (const icon of manifest.icons as Array<{ src: string }>) {
      const res = await request.get(icon.src);
      expect(res.ok(), icon.src).toBe(true);
      expect(res.headers()["content-type"]).toContain("image/png");
    }
    const apple = await request.get("/icons/apple-touch-icon.png");
    expect(apple.ok()).toBe(true);
    for (const brand of ["tuhotel-icon.svg", "tuhotel-icon-inverse.svg"]) {
      expect((await request.get(`/brand/${brand}`)).ok(), brand).toBe(true);
    }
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

    // Y al entrar directo por URL: 404 limpio, no el error genérico (E6).
    const hotelId = page.url().match(/\/dashboard\/([^/]+)\//)?.[1];
    expect(hotelId).toBeTruthy();
    await page.goto(`/dashboard/${hotelId}/settings`);
    await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
  });
});
