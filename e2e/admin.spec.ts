import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, PLATFORM_ADMIN, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

test.describe("/admin (admin global)", () => {
  test("crea un usuario, le cambia el rol y le desactiva el acceso", async ({
    page,
  }) => {
    test.skip(
      !PLATFORM_ADMIN.password,
      "Definí E2E_PLATFORM_ADMIN_PASSWORD o E2E_HOTEL_ADMIN_PASSWORD para probar /admin.",
    );

    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    expect(hotel).toBeTruthy();

    const email = `e2e-admin-${Date.now()}@lagiraldilla.local`;
    let createdUserId: string | null = null;

    try {
      const { enrolledMfa } = await login(
        page,
        PLATFORM_ADMIN.email,
        PLATFORM_ADMIN.password,
      );
      expect(enrolledMfa).toBe(false);

      await page.goto("/admin/usuarios");
      await expect(
        page.getByRole("heading", { name: "Usuarios", exact: true }),
      ).toBeVisible();

      // Alta de usuario con rol recepción en el hotel demo (formulario desplegable).
      await page.getByText("Nuevo usuario", { exact: true }).click();
      await page.getByPlaceholder("Nombre y apellido").fill("E2E Admin User");
      await page.getByPlaceholder("usuario@hotel.com").fill(email);
      await page
        .locator('select[name="hotelRole"]')
        .selectOption(`${hotel!.id}:reception`);
      const createForm = page.locator('form:has(select[name="hotelRole"])');
      await createForm.locator('input[name="password"]').fill("E2eTestPass123!");
      await createForm.locator('input[name="passwordConfirm"]').fill("E2eTestPass123!");
      await page.getByRole("button", { name: "Crear usuario" }).click();

      await expect(page.getByText(email).first()).toBeVisible();

      const card = page.locator("li", { hasText: email }).first();
      await expect(card.getByText("Acceso activo")).toBeVisible();

      // Rol maestro: tildar Administrador marca (y bloquea) todos los demás.
      await card
        .locator('input[name="roleCodes"][value="hotel_admin"]')
        .check();
      await expect(
        card.locator('input[name="roleCodes"][value="cafeteria"]'),
      ).toBeChecked();
      await expect(
        card.locator('input[name="roleCodes"][value="cafeteria"]'),
      ).toBeDisabled();
      await card
        .locator('input[name="roleCodes"][value="hotel_admin"]')
        .uncheck();

      // Cambio de rol: recepción -> housekeeping (multi-rol por checkboxes).
      await card
        .locator('input[name="roleCodes"][value="reception"]')
        .uncheck();
      await card
        .locator('input[name="roleCodes"][value="housekeeping"]')
        .check();
      await card.getByRole("button", { name: "Guardar roles" }).click();
      await expect(page.getByText("Roles actualizados")).toBeVisible();

      // Desactivación del acceso.
      await card.getByRole("button", { name: "Desactivar acceso" }).click();
      await expect(page.getByText("Acceso desactivado").first()).toBeVisible();
      await expect(card.getByText("Acceso desactivado")).toBeVisible();

      // Confirmación única (Paquete 20, Fase B): pregunta en la pantalla, «Cancelar»
      // no borra y «Sí, eliminar» borra la cuenta de prueba.
      await card.getByRole("button", { name: "Eliminar usuario" }).click();
      const ask = card.getByRole("group", { name: /^¿Eliminar definitivamente a / });
      await expect(ask).toBeVisible();
      await ask.getByRole("button", { name: "Cancelar" }).click();
      await expect(ask).toHaveCount(0);
      await expect(page.getByText(email).first()).toBeVisible();
      await card.getByRole("button", { name: "Eliminar usuario" }).click();
      await card.getByRole("group", { name: /^¿Eliminar definitivamente a / })
        .getByRole("button", { name: "Sí, eliminar" })
        .click();
      await expect(page.getByText(email)).toHaveCount(0);
    } finally {
      const { data: users } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      const created = users.users.find((u) => u.email === email);
      createdUserId = created?.id ?? null;
      if (createdUserId) {
        await admin.from("memberships").delete().eq("user_id", createdUserId);
        await admin.auth.admin.deleteUser(createdUserId);
      }
    }
  });

  test("un usuario de hotel no puede entrar al panel global (404)", async ({
    page,
  }) => {
    const { enrolledMfa } = await login(
      page,
      DEMO.owner.email,
      DEMO.owner.password,
    );
    expect(enrolledMfa).toBe(false);

    await page.waitForURL(/\/dashboard\/[^/]+\/calendar/);
    const hotelId = page.url().match(/dashboard\/([^/]+)/)?.[1] ?? "";
    expect(hotelId).toBeTruthy();

    for (const route of [
      "/admin",
      "/admin/hoteles",
      `/admin/hoteles/${hotelId}`,
      "/admin/auditoria",
    ]) {
      await page.goto(route);
      await expect(page.getByText(/404/).first()).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Resumen" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "Administración global" }),
      ).toHaveCount(0);
    }
  });
});
