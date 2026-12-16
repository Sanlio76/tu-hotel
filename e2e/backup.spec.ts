import { existsSync, readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, PLATFORM_ADMIN, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

async function demoHotelId(): Promise<string> {
  const { data: hotel } = await serviceClient()
    .from("hotels")
    .select("id")
    .eq("slug", "demo-giraldilla")
    .single();
  expect(hotel).toBeTruthy();
  return hotel!.id as string;
}

type BackupJson = {
  meta: { hotel: { id: string; slug: string } };
  configuracion: Array<Record<string, unknown>>;
  reservas: Array<Record<string, unknown>>;
  huespedes: Array<Record<string, unknown>>;
  pagos: Array<Record<string, unknown>>;
  habitaciones: Array<Record<string, unknown>>;
  cuentas_pago: Array<Record<string, unknown>>;
  archivos: Array<Record<string, unknown>>;
  [key: string]: unknown;
};

async function downloadBackup(page: import("@playwright/test").Page): Promise<BackupJson> {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    page.getByRole("link", { name: "Descargar respaldo de mis datos" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^respaldo-demo-giraldilla-.*\.json$/);
  const path = await download.path();
  expect(path).toBeTruthy();
  return JSON.parse(readFileSync(path!, "utf8")) as BackupJson;
}

test.describe("respaldo de datos del hotel (M11)", () => {
  test("el dueño descarga el JSON solo con datos del hotel demo y secretos redactados", async ({ page }) => {
    test.setTimeout(180_000);
    const hotelId = await demoHotelId();

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/settings`);
    await expect(page.getByRole("heading", { name: "Respaldo de mis datos" })).toBeVisible();
    await expect(page.getByText(/Contiene datos personales de huéspedes/)).toBeVisible();

    const backup = await downloadBackup(page);
    expect(backup.meta.hotel).toMatchObject({ id: hotelId, slug: "demo-giraldilla" });
    expect(backup.configuracion).toHaveLength(1);
    expect(backup.configuracion[0].slug).toBe("demo-giraldilla");

    // Aislamiento: cada sección trae únicamente filas del hotel demo.
    for (const rows of [backup.reservas, backup.huespedes, backup.pagos, backup.habitaciones]) {
      for (const row of rows) expect(row.hotel_id).toBe(hotelId);
    }

    // Secretos redactados donde haya valores.
    for (const row of backup.cuentas_pago) {
      if (row.access_token !== null) expect(row.access_token).toBe("[redacted]");
      if (row.webhook_secret !== null) expect(row.webhook_secret).toBe("[redacted]");
    }
    for (const row of backup.reservas) {
      if (row.charge_pin_hash !== null) expect(row.charge_pin_hash).toBe("[redacted]");
      if (row.checkin_token !== null) expect(row.checkin_token).toBe("[redacted]");
    }

    // Archivos del hotel: rutas del propio hotel en el bucket website.
    for (const file of backup.archivos) {
      expect(String(file.path)).toMatch(new RegExp(`^${hotelId}/`));
      expect(String(file.url)).toContain(hotelId);
    }
  });

  test("recepción no puede descargar el respaldo (403) ni ve el botón", async ({ page }) => {
    test.skip(!DEMO.reception, "Definí E2E_RECEPTION_EMAIL/PASSWORD para probar el rol sin permiso.");
    test.setTimeout(120_000);
    const hotelId = await demoHotelId();

    await login(page, DEMO.reception!.email, DEMO.reception!.password);
    await page.goto(`/dashboard/${hotelId}/settings`);
    await expect(page.getByRole("link", { name: "Descargar respaldo de mis datos" })).toHaveCount(0);

    const response = await page.request.get(`/api/hotels/${hotelId}/backup`);
    expect(response.status()).toBe(403);
  });

  test("espejo en /admin: el admin global descarga el respaldo del hotel demo", async ({ page }) => {
    test.skip(
      !PLATFORM_ADMIN.password,
      "Definí E2E_PLATFORM_ADMIN_PASSWORD o E2E_HOTEL_ADMIN_PASSWORD para probar /admin.",
    );
    test.setTimeout(180_000);
    const hotelId = await demoHotelId();

    await login(page, PLATFORM_ADMIN.email, PLATFORM_ADMIN.password);
    await page.goto(`/admin/hoteles/${hotelId}`);
    await expect(page.getByRole("heading", { name: "Respaldo de datos del hotel" })).toBeVisible();

    const backup = await downloadBackup(page);
    expect(backup.meta.hotel).toMatchObject({ id: hotelId, slug: "demo-giraldilla" });
    expect(backup.configuracion).toHaveLength(1);
  });
});
