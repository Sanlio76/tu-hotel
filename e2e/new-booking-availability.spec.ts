import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function plusDays(base: Date, n: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return iso(d);
}

test.describe("nueva reserva: disponibilidad por fechas (H16)", () => {
  test("la habitación bloqueada queda deshabilitada con el motivo, se destilda y se habilita al cambiar las fechas", async ({
    page,
  }) => {
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const { data: room } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotel!.id)
      .eq("status", "active")
      .order("sort_order", { ascending: true })
      .limit(1)
      .single();

    // Fechas lejanas y distintas en cada corrida para no chocar con otras pruebas.
    const offset = 2000 + Math.floor(Math.random() * 3000);
    const today = new Date();
    const blockIn = plusDays(today, offset);
    const blockOut = plusDays(today, offset + 3);
    const reason = `QA H16 ${Date.now()}`;
    const { data: block, error } = await admin
      .from("room_blocks")
      .insert({ hotel_id: hotel!.id, room_id: room!.id, reason, check_in: blockIn, check_out: blockOut })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      // Llega con la habitación preseleccionada (como desde el calendario) y fechas dentro del bloqueo.
      await page.goto(
        `/dashboard/${hotel!.id}/bookings/new?checkIn=${plusDays(today, offset + 1)}&checkOut=${plusDays(today, offset + 2)}&roomId=${room!.id}`,
      );
      await expect(page.getByRole("heading", { name: "Nueva reserva" })).toBeVisible();
      const casilla = page.locator(`#room-${room!.id}`);
      await expect(casilla).toBeDisabled();
      await expect(casilla).not.toBeChecked();
      await expect(page.locator(`#room-${room!.id}-reason`)).toHaveText(`No disponible: Bloqueada · ${reason}`);
      await expect(page.getByText(`Se destildó la habitación ${room!.code}: no está libre en esas fechas.`)).toBeVisible();

      // Fechas después del bloqueo: vuelve a estar disponible y se puede tildar.
      await page.locator('input[name="checkIn"]').fill(blockOut);
      await page.locator('input[name="checkOut"]').fill(plusDays(today, offset + 5));
      await expect(casilla).toBeEnabled();
      await expect(page.locator(`#room-${room!.id}-reason`)).toHaveCount(0);
      await casilla.check();
      await expect(casilla).toBeChecked();

      // Volver a fechas bloqueadas la destilda de nuevo.
      await page.locator('input[name="checkIn"]').fill(blockIn);
      await expect(casilla).toBeDisabled();
      await expect(casilla).not.toBeChecked();
    } finally {
      await admin.from("room_blocks").delete().eq("id", block!.id);
    }
  });
});
