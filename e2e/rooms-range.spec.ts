import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

// Números altos que el demo no usa; se borran antes y después.
const CODES = ["9901", "9902", "9903", "9904", "9905"];

async function demoHotelId(): Promise<string> {
  const { data } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
  return data!.id as string;
}

async function cleanup(hotelId: string) {
  await admin.from("rooms").delete().eq("hotel_id", hotelId).in("code", CODES);
}

/** E.137: «Cargar varias a la vez» crea un rango de habitaciones, todas o ninguna. */
test.describe("Alojamiento: cargar varias habitaciones (E.137)", () => {
  test("crea 9901 a 9903 y no crea nada si el rango choca con una existente", async ({ page }) => {
    test.skip(!DEMO.owner.password, "falta E2E_HOTEL_ADMIN_PASSWORD");
    test.setTimeout(90_000);
    const hotelId = await demoHotelId();
    await cleanup(hotelId);
    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);
      await page.getByRole("link", { name: "Cargar varias a la vez" }).click();
      const panel = page.getByRole("dialog", { name: "Cargar varias habitaciones" });
      await expect(panel).toBeVisible();
      await panel.getByLabel("Desde").fill("9901");
      await panel.getByLabel("Hasta").fill("9903");
      await panel.getByLabel("Piso (opcional)").fill("99");
      await panel.getByRole("button", { name: "Crear habitaciones" }).click();
      await expect(page.getByText("3 habitaciones creadas (9901 a 9903)")).toBeVisible({ timeout: 20000 });

      const { data: created } = await admin
        .from("rooms")
        .select("code, floor, status")
        .eq("hotel_id", hotelId)
        .in("code", CODES)
        .order("code");
      expect(created).toEqual([
        { code: "9901", floor: "99", status: "active" },
        { code: "9902", floor: "99", status: "active" },
        { code: "9903", floor: "99", status: "active" },
      ]);

      // Rango que choca con 9903: avisa cuál y no crea 9904 ni 9905.
      await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones&varias=1`);
      await panel.getByLabel("Desde").fill("9903");
      await panel.getByLabel("Hasta").fill("9905");
      await panel.getByRole("button", { name: "Crear habitaciones" }).click();
      await expect(page.getByText("Ya existe la habitación 9903. No se creó ninguna.")).toBeVisible({
        timeout: 20000,
      });
      const { count } = await admin
        .from("rooms")
        .select("id", { count: "exact", head: true })
        .eq("hotel_id", hotelId)
        .in("code", CODES);
      expect(count).toBe(3);
    } finally {
      await cleanup(hotelId);
    }
  });
});
