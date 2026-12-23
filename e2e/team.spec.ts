import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

test.describe("equipo por hotel (aislamiento)", () => {
  test("el admin de un hotel solo ve y entra a su equipo", async ({ page }) => {
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );

    const { data: hotels } = await admin
      .from("hotels")
      .select("id, slug")
      .in("slug", ["demo-giraldilla", "demo-otro-hotel"]);
    const mine = hotels?.find((h) => h.slug === "demo-giraldilla");
    const other = hotels?.find((h) => h.slug === "demo-otro-hotel");
    expect(mine).toBeTruthy();
    expect(other).toBeTruthy();

    // Un usuario que SOLO pertenece al otro hotel (no debe aparecer).
    const { data: otherMembers } = await admin
      .from("memberships")
      .select("user_id")
      .eq("hotel_id", other!.id);
    const { data: myMembers } = await admin
      .from("memberships")
      .select("user_id")
      .eq("hotel_id", mine!.id);
    const myIds = new Set((myMembers ?? []).map((m) => m.user_id as string));
    const outsiderId = (otherMembers ?? [])
      .map((m) => m.user_id as string)
      .find((id) => !myIds.has(id));
    let outsiderEmail: string | null = null;
    if (outsiderId) {
      const { data } = await admin.auth.admin.getUserById(outsiderId);
      outsiderEmail = data.user?.email ?? null;
    }

    const { enrolledMfa } = await login(
      page,
      DEMO.owner.email,
      DEMO.owner.password,
    );
    expect(enrolledMfa).toBe(false);

    // Su propio equipo: ve a su gente y no ve a los del otro hotel.
    await page.goto(`/dashboard/${mine!.id}/team`);
    await expect(
      page.getByRole("heading", { name: /Equipo/ }),
    ).toBeVisible();
    await expect(page.getByText(DEMO.owner.email).first()).toBeVisible();
    if (outsiderEmail) {
      await expect(page.getByText(outsiderEmail)).toHaveCount(0);
    }

    // El equipo del otro hotel: sin permiso (pantalla de error, sin datos).
    await page.goto(`/dashboard/${other!.id}/team`);
    await expect(
      page.getByRole("heading", { name: /Equipo/ }),
    ).toHaveCount(0);
    await expect(page.getByText("Algo salió mal")).toBeVisible();
    if (outsiderEmail) {
      await expect(page.getByText(outsiderEmail)).toHaveCount(0);
    }
  });

  test("pestañas Personas · Roles, alta desde el panel, roles y eliminar con confirmación (Paquete 20, Fase C)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;
    const email = `e2e-team-${Date.now()}@lagiraldilla.local`;

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/team`);
      const tabs = page.getByRole("navigation", { name: "Equipo" });
      await expect(tabs.getByRole("link", { name: /^Personas \d+$/ })).toHaveAttribute("aria-current", "page");

      // Pestaña Roles: qué puede hacer cada rol, sin editar permisos.
      await tabs.getByRole("link", { name: /^Roles \d+$/ }).click();
      await expect(page).toHaveURL(/tab=roles/);
      const reception = page.getByRole("listitem", { name: "Rol Recepción" });
      await reception.getByText(/Qué puede hacer/).click();
      await expect(reception).toContainText("Registrar check-in y check-out");
      await page.reload();
      await expect(tabs.getByRole("link", { name: /^Roles \d+$/ })).toHaveAttribute("aria-current", "page");

      // Alta desde el panel.
      await tabs.getByRole("link", { name: /^Personas \d+$/ }).click();
      await page.getByRole("link", { name: "+ Nuevo usuario" }).click();
      const create = page.getByRole("dialog", { name: "Nuevo usuario" });
      await create.getByLabel("Nombre y apellido").fill("E2E Equipo");
      await create.getByLabel("Email").fill(email);
      await create.locator('input[name="roleCodes"][value="reception"]').check();
      await create.locator('input[name="password"]').fill("E2eTestPass123!");
      await create.locator('input[name="passwordConfirm"]').fill("E2eTestPass123!");
      await create.getByRole("button", { name: "Crear usuario" }).click();
      await expect(page.getByText(email).first()).toBeVisible();

      // Su fila abre el panel: cambiar roles con su Guardar.
      // Etapa 22: la lista son tarjetas (ya no hay filas de tabla).
      const row = page.getByRole("listitem").filter({ hasText: email });
      await expect(row).toContainText("Recepción");
      await page.getByRole("link", { name: "Persona E2E Equipo", exact: true }).click();
      const panel = page.getByRole("dialog", { name: "E2E Equipo" });
      await panel.locator('input[name="roleCodes"][value="housekeeping"]').check();
      await panel.getByRole("button", { name: "Guardar roles" }).click();
      await expect(page.getByText("Roles actualizados")).toBeVisible();
      await expect(page.getByRole("listitem").filter({ hasText: email })).toContainText("Limpieza");

      // Eliminar: pregunta en el panel, «Cancelar» no borra, «Sí, eliminar» borra.
      await page.getByRole("link", { name: "Persona E2E Equipo", exact: true }).click();
      await panel.getByRole("button", { name: "Eliminar", exact: true }).click();
      const ask = panel.getByRole("group", { name: /^¿Eliminar a E2E Equipo de este hotel\?/ });
      await ask.getByRole("button", { name: "Cancelar" }).click();
      await expect(ask).toHaveCount(0);
      await panel.getByRole("button", { name: "Eliminar", exact: true }).click();
      await ask.getByRole("button", { name: "Sí, eliminar" }).click();
      await expect(page.getByText(email)).toHaveCount(0);
    } finally {
      // Limpieza siempre: la cuenta de prueba no queda en el hotel demo.
      const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const created = users.users.find((u) => u.email === email);
      if (created) {
        await admin.from("memberships").delete().eq("user_id", created.id);
        await admin.auth.admin.deleteUser(created.id);
      }
    }
  });
});
