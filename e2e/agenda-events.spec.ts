import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PASSWORD = process.env.E2E_HOTEL_ADMIN_PASSWORD ?? "";
const EDITOR_EMAIL =
  process.env.E2E_EDITOR_EMAIL ?? "e2e-editor@lagiraldilla.local";
const PRIVADO_EMAIL =
  process.env.E2E_EDITOR_PRIVADO_EMAIL ?? "e2e-editor-privado@lagiraldilla.local";
const PLATFORM_EMAIL =
  process.env.E2E_PLATFORM_ADMIN_EMAIL ?? "e2e-platform@lagiraldilla.local";

// Eventos creados por la corrida: se borran al terminar cada prueba, pase o falle,
// para no dejar «Fiesta E2E» / «Show E2E» en la Agenda pública demo.
const createdTitles: string[] = [];

test.afterEach(async () => {
  if (createdTitles.length === 0) return;
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
  await admin.from("agenda_events").delete().in("title", createdTitles.splice(0));
});

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/(dashboard|admin|editor)(\/|$)/, { timeout: 30000 });
}

async function createEvent(page: Page, title: string) {
  createdTitles.push(title);
  // «Nuevo evento» pide solo el título; lo demás se completa en el estudio, que guarda solo (D-197).
  await page.goto("/editor/eventos/nuevo");
  await page.getByLabel("Título", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Crear borrador" }).click();
  await expect(page).toHaveURL(/\/editor\/eventos\/[0-9a-f-]+/, { timeout: 30000 });
  const checklist = page.getByTestId("event-checklist");
  await expect(checklist).toContainText("Falta para enviar");
  await page.getByLabel("Resumen corto").fill("Resumen de prueba E2E");
  await page.getByLabel("Descripción completa").fill("Descripción de prueba E2E.");
  await page.getByLabel("Lugar", { exact: true }).fill("Plaza E2E");
  // Agregar la fecha envía otro formulario: antes se guarda lo pendiente.
  await page.locator('input[name="startsAt"]').fill("2099-01-10T20:00");
  await page.locator('input[name="endsAt"]').fill("2099-01-10T23:00");
  await page.getByRole("button", { name: "Agregar fecha" }).click();
  await expect(page.getByText("Fecha agregada")).toBeVisible({ timeout: 30000 });
  await expect(checklist).toContainText("Listo para", { timeout: 30000 });
  // Lo escrito antes de agregar la fecha quedó guardado.
  await page.reload();
  await expect(page.getByLabel("Lugar", { exact: true })).toHaveValue("Plaza E2E");
}

test.describe("agenda: flujo de publicación (Parte B)", () => {
  test("editor municipal publica directo", async ({ page }) => {
    test.setTimeout(180_000);
    test.skip(!PASSWORD, "falta E2E_HOTEL_ADMIN_PASSWORD");
    const title = `Fiesta E2E ${Date.now()}`;

    await login(page, EDITOR_EMAIL);
    await expect(page).toHaveURL(/\/editor\/eventos/, { timeout: 30000 });
    await createEvent(page, title);

    await page.getByRole("button", { name: "Publicar", exact: true }).click();
    await expect(page.getByText("Publicado", { exact: true }).first()).toBeVisible({
      timeout: 30000,
    });

    await page.goto("/editor/eventos");
    await expect(page.locator("li", { hasText: title })).toContainText("Publicado");
  });

  test("privado: envía, admin rechaza con motivo, corrige, admin aprueba", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    test.skip(!PASSWORD, "falta E2E_HOTEL_ADMIN_PASSWORD");
    const title = `Show E2E ${Date.now()}`;

    // Editor privado crea y envía a revisión.
    await login(page, PRIVADO_EMAIL);
    await expect(page).toHaveURL(/\/editor\/eventos/, { timeout: 30000 });
    await createEvent(page, title);
    const eventUrl = page.url();
    await page.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(page.getByText("En revisión").first()).toBeVisible({ timeout: 30000 });

    // Cambio de sesión al admin global: rechaza con motivo desde la cola.
    await page.getByRole("button", { name: "Salir" }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 30000 });
    await login(page, PLATFORM_EMAIL);
    await page.goto("/admin/agenda");
    await page.getByLabel(`Motivo del rechazo de ${title}`).fill("Falta el lugar exacto");
    const row = page.locator("li", { hasText: title }).first();
    await row.getByRole("button", { name: "Rechazar" }).click();
    await expect(page).toHaveURL(/ok=Evento%20rechazado/, { timeout: 30000 });

    // El editor ve el motivo, corrige el lugar y reenvía.
    await page.getByRole("button", { name: "Salir" }).click();
    await login(page, PRIVADO_EMAIL);
    await page.goto(eventUrl);
    await expect(page.getByText(/Motivo del rechazo: Falta el lugar exacto/)).toBeVisible({
      timeout: 30000,
    });
    // Rechazado se guarda solo: sin botón de guardar.
    await page.getByLabel("Lugar", { exact: true }).fill("Teatro E2E, Calle 9");
    await expect(page.getByTestId("save-status")).toContainText("Guardado", { timeout: 30000 });
    await page.getByRole("button", { name: "Enviar a revisión" }).click();
    await expect(page.getByText("En revisión").first()).toBeVisible({ timeout: 30000 });

    // Admin aprueba: queda aprobado, pendiente de pago.
    await page.getByRole("button", { name: "Salir" }).click();
    await login(page, PLATFORM_EMAIL);
    await page.goto("/admin/agenda");
    const approveButton = page
      .locator("li", { hasText: title })
      .first()
      .getByRole("button", { name: "Aprobar" });
    await expect(approveButton).toBeVisible();
    // Margen para que React hidrate el server action antes del clic.
    await page.waitForTimeout(2000);
    await approveButton.click();
    await expect(page).toHaveURL(/ok=/, { timeout: 30000 });
    await page
      .locator('select[name="status"]', { hasText: "Todos los estados" })
      .selectOption("approved_unpaid");
    await expect(page.locator("li", { hasText: title })).toContainText(
      "Aprobado, pendiente de pago",
    );
  });
});
