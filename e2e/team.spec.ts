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

    // Confirmación única (Paquete 20, Fase B): «Eliminar» pregunta en la pantalla y
    // «Cancelar» no borra nada.
    const remove = page.getByRole("button", { name: "Eliminar", exact: true }).first();
    if (await remove.count()) {
      await remove.click();
      const ask = page.getByRole("group", { name: /^¿Eliminar a .* de este hotel\?/ });
      await expect(ask).toBeVisible();
      await expect(ask.getByRole("button", { name: "Sí, eliminar" })).toBeVisible();
      await ask.getByRole("button", { name: "Cancelar" }).click();
      await expect(ask).toHaveCount(0);
      const { count } = await admin
        .from("memberships")
        .select("user_id", { count: "exact", head: true })
        .eq("hotel_id", mine!.id);
      expect(count).toBe(myIds.size);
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
});
