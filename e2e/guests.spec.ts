import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const stamp = Date.now();
const guestName = `Expediente E2E ${stamp}`;
const guestEmail = `expediente-e2e-${stamp}@demo.local`;

test.describe("huéspedes: expediente e historial", () => {
  test.afterAll(async () => {
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    await admin.from("guests").delete().ilike("email", "expediente-e2e-%@demo.local");
  });

  test("alta, expediente con pestañas y duplicado por email bloqueado", async ({ page }) => {
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    expect(hotel).toBeTruthy();
    const guestsPath = `/dashboard/${hotel!.id}/guests`;

    await login(page, DEMO.owner.email, DEMO.owner.password);

    // Alta desde el formulario de la lista.
    await page.goto(guestsPath);
    await expect(
      page.getByRole("heading", { name: "Huéspedes", exact: true }),
    ).toBeVisible();
    await page.getByText("Nuevo huésped").click();
    await page.getByPlaceholder("Nombre completo").fill(guestName);
    await page.getByPlaceholder("Email").fill(guestEmail);
    await page.getByRole("button", { name: "Crear huésped" }).click();
    await expect(page.getByText("Huésped creado")).toBeVisible({ timeout: 20000 });

    // La fila ofrece el expediente.
    const row = page.locator("tr", { hasText: guestName });
    await expect(row.getByRole("link", { name: "Expediente" })).toBeVisible();
    await row.getByRole("link", { name: "Expediente" }).click();

    // Pestaña Datos: la ficha editable, sin el historial mezclado.
    await expect(page.getByRole("heading", { name: guestName })).toBeVisible({
      timeout: 20000,
    });
    await expect(page.locator('input[name="email"]')).toHaveValue(guestEmail);
    await expect(page.getByText("Todavía no tiene estadías")).toHaveCount(0);

    // Pestaña Historial: resumen y vacío (recién creado, sin reservas).
    await page.getByRole("link", { name: "Historial de estadías" }).click();
    await expect(page.getByText("Estadías registradas")).toBeVisible({
      timeout: 20000,
    });
    await expect(page.getByText("Todavía no tiene estadías")).toBeVisible();

    // Volver a Datos conserva la selección.
    await page.getByRole("link", { name: "Datos", exact: true }).click();
    await expect(page.locator('input[name="email"]')).toHaveValue(guestEmail);

    // Reintentar el alta con el mismo email: avisa y abre la ficha existente.
    await page.goto(guestsPath);
    await page.getByText("Nuevo huésped").click();
    await page.getByPlaceholder("Nombre completo").fill("Copia E2E");
    await page.getByPlaceholder("Email").fill(guestEmail.toUpperCase());
    await page.getByRole("button", { name: "Crear huésped" }).click();
    await expect(page.getByText(/Ya existe un huésped con ese email/)).toBeVisible({
      timeout: 20000,
    });
  });
});
