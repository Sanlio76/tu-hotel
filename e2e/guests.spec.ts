import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const stamp = Date.now();
const guestName = `Expediente E2E ${stamp}`;
const guestEmail = `expediente-e2e-${stamp}@demo.local`;
const guestEmail2 = `expediente-e2e-${stamp}-2@demo.local`;
const guestEmail3 = `expediente-e2e-${stamp}-3@demo.local`;

test.describe("huéspedes: expediente e historial", () => {
  test.afterAll(async () => {
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    const { data: testGuests } = await admin
      .from("guests")
      .select("id")
      .ilike("email", "expediente-e2e-%@demo.local");
    const guestIds = (testGuests ?? []).map((g) => g.id as string);
    if (guestIds.length > 0) {
      await admin.from("bookings").delete().in("guest_id", guestIds);
    }
    await admin.from("guests").delete().ilike("email", "expediente-e2e-%@demo.local");
  });

  test("alta, expediente con pestañas y duplicado por email bloqueado", async ({ page }) => {
    // Recorrido largo (alta, expediente, reserva y pop-up): 30 s no alcanzan contra staging.
    test.setTimeout(90_000);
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
    await page.getByPlaceholder("Email", { exact: true }).fill(guestEmail);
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
    await page.getByPlaceholder("Email", { exact: true }).fill(guestEmail.toUpperCase());
    await page.getByRole("button", { name: "Crear huésped" }).click();
    await expect(page.getByText(/Ya existe un huésped con ese email/)).toBeVisible({
      timeout: 20000,
    });

    // En la reserva nueva, escribir el email sugiere la ficha recurrente y la completa con un clic.
    await page.goto(`/dashboard/${hotel!.id}/bookings/new`);
    await page.getByPlaceholder("Email (opcional)").fill(guestEmail);
    await expect(page.getByText("Ya existe un huésped con esos datos")).toBeVisible({
      timeout: 20000,
    });
    await page.getByRole("button", { name: "Usar este huésped" }).click();
    await expect(page.getByPlaceholder("Nombre completo")).toHaveValue(guestName);

    // Alta con el mismo nombre pero otro email: pop-up de posible duplicado.
    await page.goto(guestsPath);
    await page.getByText("Nuevo huésped").click();
    await page.getByPlaceholder("Nombre completo").fill(guestName);
    await page.getByPlaceholder("Email", { exact: true }).fill(guestEmail2);
    await page.getByRole("button", { name: "Crear huésped" }).click();
    await expect(
      page.getByRole("heading", { name: "Posible huésped ya registrado" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Coincide: mismo nombre/)).toBeVisible();
    await page
      .getByRole("button", { name: "Crear huésped nuevo de todos modos" })
      .click();
    await expect(page.getByText("Huésped creado")).toBeVisible({ timeout: 20000 });

  });

  test("reserva de panel con mismo nombre y otro email: pop-up y uso de la ficha", async ({ page }) => {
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

    const bookingName = `Reserva Dup E2E ${stamp}`;
    const { error: insertError } = await admin.from("guests").insert({
      hotel_id: hotel!.id,
      full_name: bookingName,
      email: guestEmail3,
    });
    expect(insertError).toBeNull();

    await login(page, DEMO.owner.email, DEMO.owner.password);

    // El pop-up pregunta si cambió los datos; al usar la ficha y tildar
    // actualizar, se crea la reserva sobre esa ficha (sin crear otra).
    await page.goto(`/dashboard/${hotel!.id}/bookings/new`);
    await page.locator('input[name="guestName"]').fill(bookingName);
    await page
      .locator('input[name="guestEmail"]')
      .fill(`expediente-e2e-${stamp}-nuevo@demo.local`);
    await page.locator('input[name="checkIn"]').fill("2028-03-10");
    await page.locator('input[name="checkOut"]').fill("2028-03-12");
    await page.locator('input[name="roomId"]').first().check();
    await page.getByRole("button", { name: "Crear reserva" }).click();
    await expect(
      page.getByRole("heading", { name: "Posible huésped ya registrado" }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Coincide: mismo nombre/)).toBeVisible();
    await page.locator('input[name="updateExistingGuest"]').first().check();
    await page
      .getByRole("button", { name: "Usar esta ficha para la reserva" })
      .first()
      .click();
    await expect(page.getByText("Reserva creada")).toBeVisible({ timeout: 20000 });
  });
});
