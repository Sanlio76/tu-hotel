import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PASSWORD = process.env.E2E_HOTEL_ADMIN_PASSWORD ?? "";
const OWNER_EMAIL = process.env.E2E_HOTEL_ADMIN_EMAIL ?? "";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/(dashboard|admin|editor)(\/|$)/, { timeout: 30000 });
}

test.describe("comercio: puntos de venta por usuario", () => {
  test("un vendedor restringido solo ve sus puntos; Equipo permite cambiar la asignación", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    test.skip(!PASSWORD || !OWNER_EMAIL, "faltan credenciales E2E del hotel");

    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, enabled_modules, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    expect(hotel).toBeTruthy();
    const hotelId = hotel!.id as string;
    const originalModules = hotel!.enabled_modules as string[];
    const originalSettings = hotel!.settings as Record<string, unknown>;
    await admin
      .from("hotels")
      .update({
        enabled_modules: Array.from(new Set([...originalModules, "comercio"])),
        settings: { ...originalSettings, modules_configured: true },
      })
      .eq("id", hotelId);

    const stamp = Date.now();
    const nameA = `Punto Restringido A ${stamp}`;
    const nameB = `Punto Restringido B ${stamp}`;
    const prodA = `Prod Restringido A ${stamp}`;
    const prodB = `Prod Restringido B ${stamp}`;

    const { data: pointA } = await admin
      .from("pos_points")
      .insert({ hotel_id: hotelId, name: nameA, active: true })
      .select("id")
      .single();
    const { data: pointB } = await admin
      .from("pos_points")
      .insert({ hotel_id: hotelId, name: nameB, active: true })
      .select("id")
      .single();
    await admin.from("pos_products").insert([
      { hotel_id: hotelId, point_id: pointA!.id, category: "Restringido", name: prodA, price_cents: 1000, active: true },
      { hotel_id: hotelId, point_id: pointB!.id, category: "Restringido", name: prodB, price_cents: 2000, active: true },
    ]);

    // Usuario de cafetería (pos.sell) restringido solo al punto A.
    const cafeEmail = `e2e-cafe-${stamp}@lagiraldilla.local`;
    const { data: createdUser, error: userError } = await admin.auth.admin.createUser({
      email: cafeEmail,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: "E2E Cafetería Restringida" },
    });
    expect(userError).toBeNull();
    const cafeUserId = createdUser!.user!.id;
    await admin.from("profiles").upsert({
      id: cafeUserId,
      full_name: "E2E Cafetería Restringida",
      is_platform_admin: false,
    });
    const { data: cafeRole } = await admin
      .from("roles")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("code", "cafeteria")
      .single();
    const { data: membership } = await admin
      .from("memberships")
      .insert({
        hotel_id: hotelId,
        user_id: cafeUserId,
        role_id: cafeRole!.id,
        pos_points_restricted: true,
      })
      .select("id")
      .single();
    await admin.from("membership_pos_points").insert({
      membership_id: membership!.id,
      hotel_id: hotelId,
      point_id: pointA!.id,
    });

    try {
      // La cafetería solo ve su punto asignado al vender.
      await login(page, cafeEmail);
      await page.goto(`/dashboard/${hotelId}/comercio`);
      await expect(page.getByRole("heading", { name: "Comercio" })).toBeVisible({ timeout: 30000 });
      await page.locator("#pos-point-select").fill("Punto Restringido B");
      await expect(page.getByRole("button", { name: nameB, exact: true })).toBeHidden();
      await page.locator("#pos-point-select").fill("Punto Restringido A");
      await page.getByRole("button", { name: nameA, exact: true }).click();
      await expect(page.getByRole("button", { name: `Agregar ${prodA}` })).toBeVisible();
      await expect(page.getByRole("button", { name: `Agregar ${prodB}` })).toBeHidden();

      // La dueña cambia la asignación desde Equipo: solo punto B.
      await login(page, OWNER_EMAIL);
      // Equipo (Paquete 20, Fase C): la fila de la persona abre su panel.
      await page.goto(`/dashboard/${hotelId}/team?q=${encodeURIComponent(cafeEmail)}`);
      await page.getByRole("link", { name: "Persona E2E Cafetería Restringida", exact: true }).click();
      const row = page.getByRole("dialog", { name: "E2E Cafetería Restringida" });
      await expect(row).toBeVisible({ timeout: 30000 });
      await row.locator('input[value="' + pointA!.id + '"]').uncheck();
      await row.locator('input[value="' + pointB!.id + '"]').check();
      await row.getByRole("button", { name: "Guardar puntos de venta" }).click();
      await expect(page).toHaveURL(/ok=Puntos%20de%20venta%20actualizados/, { timeout: 30000 });

      // Al volver, la cafetería ahora solo ve el punto B.
      await login(page, cafeEmail);
      await page.goto(`/dashboard/${hotelId}/comercio`);
      await expect(page.getByRole("heading", { name: "Comercio" })).toBeVisible({ timeout: 30000 });
      await expect(page.getByRole("button", { name: `Agregar ${prodB}` })).toBeVisible({ timeout: 30000 });
      await expect(page.getByRole("button", { name: `Agregar ${prodA}` })).toBeHidden();
    } finally {
      await admin.from("pos_products").delete().in("point_id", [pointA!.id, pointB!.id]);
      await admin.from("pos_points").delete().in("id", [pointA!.id, pointB!.id]);
      await admin.auth.admin.deleteUser(cafeUserId);
      await admin
        .from("hotels")
        .update({ enabled_modules: originalModules, settings: originalSettings })
        .eq("id", hotelId);
    }
  });
});
