import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { login, PLATFORM_ADMIN } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

/** Contraseña de prueba generada en la corrida (nunca se imprime). */
function randomPassword(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
}

test.describe("contraseña temporal del dueño (D-191)", () => {
  test("con la marca, todo lleva al cambio; al cambiarla entra al panel y la marca se quita", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const admin = serviceClient();
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const { data: role } = await admin
      .from("roles")
      .select("id")
      .eq("hotel_id", hotel!.id)
      .eq("code", "reception")
      .single();

    const email = `e2e-temporal-${Date.now()}@demo.local`;
    const temporal = randomPassword();
    const nueva = randomPassword();
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password: temporal,
      email_confirm: true,
      app_metadata: { must_change_password: true },
    });
    expect(error).toBeNull();
    const userId = created.user!.id;

    try {
      await admin.from("profiles").upsert({ id: userId, full_name: "E2E Temporal", is_platform_admin: false });
      const { error: memberError } = await admin
        .from("memberships")
        .insert({ hotel_id: hotel!.id, user_id: userId, role_id: role!.id, status: "active" });
      expect(memberError).toBeNull();

      // Entrar con la temporal lleva al cambio, y el panel también.
      await page.goto("/login");
      await page.fill("#email", email);
      await page.fill("#password", temporal);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page).toHaveURL(/\/account\/cambiar-contrasena/, { timeout: 30_000 });
      await expect(page.getByRole("heading", { name: "Elegí tu contraseña" })).toBeVisible();

      await page.goto(`/dashboard/${hotel!.id}/bookings`);
      await expect(page).toHaveURL(/\/account\/cambiar-contrasena/, { timeout: 30_000 });

      // Las APIs privadas responden 403 mientras tanto.
      const api = await page.request.get(`/api/ical?hotel=${hotel!.id}`);
      expect(api.status()).toBe(403);

      // Las contraseñas tienen que coincidir.
      await page.fill('input[name="password"]', nueva);
      await page.fill('input[name="passwordConfirm"]', `${nueva}x`);
      await page.getByRole("button", { name: "Guardar contraseña" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "no coinciden" })).toBeVisible();

      await page.fill('input[name="password"]', nueva);
      await page.fill('input[name="passwordConfirm"]', nueva);
      await page.getByRole("button", { name: "Guardar contraseña" }).click();
      await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

      const { data: after } = await admin.auth.admin.getUserById(userId);
      expect(after.user?.app_metadata?.must_change_password).toBe(false);

      // Con la nueva entra directo al panel.
      await page.context().clearCookies();
      await login(page, email, nueva);
      expect(new URL(page.url()).pathname.startsWith("/dashboard")).toBe(true);
    } finally {
      await admin.from("memberships").delete().eq("user_id", userId);
      await admin.auth.admin.deleteUser(userId);
    }
  });

  test("el alta de hotel valida las coordenadas antes de crear nada", async ({ page }) => {
    await login(page, PLATFORM_ADMIN.email, PLATFORM_ADMIN.password);
    await page.goto("/admin/hoteles");
    await page.getByText("Nuevo hotel").click();

    const slug = `e2e-no-se-crea-${Date.now()}`;
    await page.fill('input[name="name"]', "Hotel que no se crea");
    await page.fill('input[name="slug"]', slug);
    await page.fill('input[name="city"]', "Chascomús");
    await page.fill('input[name="address"]', "Calle Falsa 123");
    await page.fill('input[name="latitude"]', "no-es-numero");
    await page.fill('input[name="longitude"]', "-58.4");
    await page.fill('input[name="contactEmail"]', "reservas@demo.local");
    await page.fill('input[name="adminFullName"]', "Dueño Prueba");
    await page.fill('input[name="adminEmail"]', "dueno-no-se-crea@demo.local");
    await page.getByRole("button", { name: "Crear hotel" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "coordenadas" })).toBeVisible();

    const { data: hotels } = await serviceClient().from("hotels").select("id").eq("slug", slug);
    expect(hotels ?? []).toHaveLength(0);
  });
});
