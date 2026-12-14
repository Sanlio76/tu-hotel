import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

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

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("contraseñas (D-198, H25)", () => {
  test("cambio propio: pide la actual, cierra las otras sesiones y la nueva vale", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const admin = serviceClient();
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const { data: role } = await admin
      .from("roles")
      .select("id")
      .eq("hotel_id", hotel!.id)
      .eq("code", "reception")
      .single();

    const email = `e2e-propia-${Date.now()}@demo.local`;
    const actual = randomPassword();
    const nueva = randomPassword();
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password: actual,
      email_confirm: true,
    });
    expect(error).toBeNull();
    const userId = created.user!.id;
    const other = await browser.newContext();

    try {
      await admin.from("profiles").upsert({ id: userId, full_name: "E2E Propia", is_platform_admin: false });
      await admin
        .from("memberships")
        .insert({ hotel_id: hotel!.id, user_id: userId, role_id: role!.id, status: "active" });

      // Otra sesión abierta en otro equipo.
      const otherPage = await other.newPage();
      await signIn(otherPage, email, actual);
      await expect(otherPage).toHaveURL(/\/dashboard/, { timeout: 30_000 });

      await signIn(page, email, actual);
      await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
      await page.goto("/account/security");
      const form = page.locator("section", { has: page.getByRole("heading", { name: "Contraseña" }) });

      // Actual incorrecta: no cambia nada.
      await form.locator('input[name="currentPassword"]').fill(`${actual}x`);
      await form.locator('input[name="password"]').fill(nueva);
      await form.locator('input[name="passwordConfirm"]').fill(nueva);
      await form.getByRole("button", { name: "Cambiar contraseña" }).click();
      await expect(form.getByRole("alert")).toContainText("no es correcta");

      await form.locator('input[name="currentPassword"]').fill(actual);
      await form.locator('input[name="password"]').fill(nueva);
      await form.locator('input[name="passwordConfirm"]').fill(nueva);
      await form.getByRole("button", { name: "Cambiar contraseña" }).click();
      await expect(form.getByRole("status")).toContainText("Contraseña cambiada", { timeout: 30_000 });

      // Esta sesión sigue; la del otro equipo se cerró.
      await page.goto("/account/security");
      await expect(page).toHaveURL(/\/account\/security/);
      await otherPage.goto(`/dashboard/${hotel!.id}/bookings`);
      await expect(otherPage).toHaveURL(/\/login/, { timeout: 30_000 });

      // Auditado, sin la contraseña.
      const { data: audit } = await admin
        .from("audit_log")
        .select("detail")
        .eq("action", "auth.password_changed")
        .eq("entity_id", userId);
      expect(audit).toHaveLength(1);
      expect(JSON.stringify(audit)).not.toContain(nueva);

      // La vieja ya no entra; la nueva sí.
      await page.context().clearCookies();
      await signIn(page, email, actual);
      await expect(page).toHaveURL(/error=/, { timeout: 30_000 });
      await login(page, email, nueva);
      expect(new URL(page.url()).pathname.startsWith("/dashboard")).toBe(true);
    } finally {
      await other.close();
      await admin.from("memberships").delete().eq("user_id", userId);
      await admin.auth.admin.deleteUser(userId);
    }
  });

  test("un reinicio desde Equipo obliga a cambiarla al entrar", async ({ page }) => {
    test.setTimeout(120_000);
    const admin = serviceClient();
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const { data: role } = await admin
      .from("roles")
      .select("id")
      .eq("hotel_id", hotel!.id)
      .eq("code", "reception")
      .single();

    const email = `e2e-reinicio-${Date.now()}@demo.local`;
    const { data: created } = await admin.auth.admin.createUser({
      email,
      password: randomPassword(),
      email_confirm: true,
    });
    const userId = created.user!.id;
    const reiniciada = randomPassword();

    try {
      await admin.from("profiles").upsert({ id: userId, full_name: "E2E Reinicio", is_platform_admin: false });
      await admin
        .from("memberships")
        .insert({ hotel_id: hotel!.id, user_id: userId, role_id: role!.id, status: "active" });

      await login(page, DEMO.owner.email, DEMO.owner.password);
      // Equipo (Paquete 20, Fase C): la fila de la persona abre su panel.
      await page.goto(`/dashboard/${hotel!.id}/team?q=${encodeURIComponent(email)}`);
      await page.getByRole("link", { name: "Persona E2E Reinicio", exact: true }).click();
      const card = page.getByRole("dialog", { name: "E2E Reinicio" });
      await card.getByText("Restablecer contraseña").click();
      await card.locator('input[name="password"]').fill(reiniciada);
      await card.locator('input[name="passwordConfirm"]').fill(reiniciada);
      await card.getByRole("button", { name: "Cambiar contraseña" }).click();
      await expect(page.getByText(/la va a tener que cambiar al entrar/)).toBeVisible({ timeout: 30_000 });

      const { data: after } = await admin.auth.admin.getUserById(userId);
      expect(after.user?.app_metadata?.must_change_password).toBe(true);

      await page.context().clearCookies();
      await signIn(page, email, reiniciada);
      await expect(page).toHaveURL(/\/account\/cambiar-contrasena/, { timeout: 30_000 });
    } finally {
      await admin.from("memberships").delete().eq("user_id", userId);
      await admin.auth.admin.deleteUser(userId);
    }
  });
});
