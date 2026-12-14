import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function plus(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

test.describe("calendario: confirmación única (Paquete 20, Fase C)", () => {
  let bookingId: string | null = null;
  let blockReason: string | null = null;

  // Limpieza aparte: corre aunque el test se corte por tiempo.
  test.afterEach(async () => {
    const db = admin();
    if (bookingId) {
      await db.from("booking_rooms").delete().eq("booking_id", bookingId);
      await db.from("bookings").delete().eq("id", bookingId);
      bookingId = null;
    }
    if (blockReason) {
      await db.from("room_blocks").delete().eq("reason", blockReason);
      blockReason = null;
    }
  });

  test("cancelar una reserva desde su panel y eliminar un bloqueo piden confirmación", async ({ page }) => {
    test.setTimeout(120_000);
    const db = admin();
    const { data: hotel } = await db.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;
    const { data: room } = await db
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order", { ascending: false })
      .limit(1)
      .single();

    // Reserva confirmada y bloqueo, con fechas lejanas para no chocar con el demo.
    const stamp = Date.now();
    const code = `QA-CALC-${stamp}`;
    const { data: booking, error } = await db
      .from("bookings")
      .insert({
        hotel_id: hotelId,
        code,
        check_in: plus(330),
        check_out: plus(332),
        status: "confirmed",
        total_cents: 0,
        adults: 1,
        children: 0,
      })
      .select("id")
      .single();
    expect(error).toBeNull();
    bookingId = booking!.id as string;
    await db.from("booking_rooms").insert({
      booking_id: bookingId,
      hotel_id: hotelId,
      room_id: room!.id,
      check_in: plus(330),
      check_out: plus(332),
      price_cents: 0,
      status: "confirmed",
    });
    // El prefijo «QA H16 » lo limpia también global-setup si algo queda.
    blockReason = `QA H16 confirmación ${stamp}`;
    const { error: blockError } = await db.from("room_blocks").insert({
      hotel_id: hotelId,
      room_id: room!.id,
      reason: blockReason,
      check_in: plus(336),
      check_out: plus(337),
    });
    expect(blockError).toBeNull();

    await login(page, DEMO.owner.email, DEMO.owner.password);

    // Cancelar desde el panel de la reserva (pantalla completa).
    await page.goto(`/dashboard/${hotelId}/calendar/completo?start=${plus(328)}&days=14`);
    await page.locator(`[title^="${code} ·"]`).first().click();
    const panel = page.getByRole("dialog", { name: `Reserva ${code}` });
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Cancelar reserva" }).click();
    const ask = panel.getByRole("group", { name: new RegExp(`^¿Cancelar la reserva ${code}\\?`) });
    await ask.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(ask).toHaveCount(0);
    const { data: still } = await db.from("bookings").select("status").eq("id", bookingId).single();
    expect(still!.status).toBe("confirmed");
    await panel.getByRole("button", { name: "Cancelar reserva" }).click();
    await ask.getByRole("button", { name: "Sí, cancelar reserva" }).click();
    await expect(page.getByText("Reserva cancelada")).toBeVisible({ timeout: 30_000 });
    const { data: after } = await db.from("bookings").select("status").eq("id", bookingId).single();
    expect(after!.status).toBe("cancelled");

    // Eliminar un bloqueo (lista de bloqueos del panel).
    await page.goto(`/dashboard/${hotelId}/calendar?start=${plus(334)}&days=14`);
    const item = page.getByRole("listitem").filter({ hasText: blockReason }).first();
    await item.getByRole("button", { name: "Eliminar bloqueo" }).click();
    const askBlock = item.getByRole("group", { name: /^¿Eliminar el bloqueo / });
    await askBlock.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(askBlock).toHaveCount(0);
    await item.getByRole("button", { name: "Eliminar bloqueo" }).click();
    await askBlock.getByRole("button", { name: "Sí, eliminar" }).click();
    await expect(page.getByText("Bloqueo eliminado")).toBeVisible({ timeout: 30_000 });
    const { data: blocks } = await db.from("room_blocks").select("id").eq("reason", blockReason);
    expect(blocks!.length).toBe(0);
  });
});
