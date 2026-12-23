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

test.describe("reservas: pestañas por estado (Paquete 20, Fase C)", () => {
  let bookingId: string | null = null;

  // Limpieza aparte: corre aunque el test se corte por tiempo.
  test.afterEach(async () => {
    if (!bookingId) return;
    const db = admin();
    await db.from("booking_rooms").delete().eq("booking_id", bookingId);
    await db.from("bookings").delete().eq("id", bookingId);
    bookingId = null;
  });

  test("pestañas en la URL, filtro viejo ?status= y cancelar con confirmación", async ({ page }) => {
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

    // Reserva confirmada con fechas lejanas, para no chocar con el demo.
    const code = `QA-TABS-${Date.now()}`;
    const { data: booking, error } = await db
      .from("bookings")
      .insert({
        hotel_id: hotelId,
        code,
        check_in: plus(320),
        check_out: plus(322),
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
      check_in: plus(320),
      check_out: plus(322),
      price_cents: 0,
      status: "confirmed",
    });

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/bookings?q=${code}`);
    const tabs = page.getByRole("navigation", { name: "Estados de reserva" });
    await expect(tabs.getByRole("link", { name: /^Todas \d+$/ })).toHaveAttribute("aria-current", "page");
    await expect(tabs.getByRole("link", { name: /^Confirmadas 1$/ })).toBeVisible();

    // La pestaña va en la URL y conserva la búsqueda.
    await tabs.getByRole("link", { name: /^Confirmadas/ }).click();
    await expect(page).toHaveURL(/tab=confirmadas/);
    await expect(page).toHaveURL(new RegExp(`q=${code}`));
    await expect(page.locator(`#booking-${code}`)).toBeVisible();
    await tabs.getByRole("link", { name: /^Pendientes/ }).click();
    await expect(page.locator(`#booking-${code}`)).toHaveCount(0);

    // El filtro viejo ?status= abre la pestaña que lo contiene.
    await page.goto(`/dashboard/${hotelId}/bookings?status=confirmed&q=${code}`);
    await expect(tabs.getByRole("link", { name: /^Confirmadas/ })).toHaveAttribute("aria-current", "page");

    // Cancelar pide confirmación: «Cancelar» no cancela, «Sí, cancelar reserva» sí.
    const row = page.locator(`#booking-${code}`);
    await row.getByRole("button", { name: new RegExp(`Acciones de la reserva ${code}`) }).click();
    await row.getByRole("button", { name: "Cancelar reserva" }).click();
    const ask = row.getByRole("group", { name: new RegExp(`^¿Cancelar la reserva ${code}\\?`) });
    await ask.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(ask).toHaveCount(0);
    await row.getByRole("button", { name: "Cancelar reserva" }).click();
    await ask.getByRole("button", { name: "Sí, cancelar reserva" }).click();
    await expect(page.getByText("Reserva cancelada")).toBeVisible({ timeout: 30_000 });

    await page.goto(`/dashboard/${hotelId}/bookings?tab=canceladas&q=${code}`);
    await expect(page.locator(`#booking-${code}`)).toContainText("Cancelada");
    await expect(tabs.getByRole("link", { name: /^Confirmadas 0$/ })).toBeVisible();
  });
});
