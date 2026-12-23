import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

// Período lejano y vacío: solo cuenta la reserva de esta prueba.
const FROM = "2020-02-10";
const TO = "2020-02-11";

test.describe("reportes: una sola cifra de ocupación (Paquete 20, Fase C)", () => {
  let bookingId: string | null = null;

  test.afterEach(async () => {
    if (!bookingId) return;
    const db = admin();
    await db.from("booking_rooms").delete().eq("booking_id", bookingId);
    await db.from("bookings").delete().eq("id", bookingId);
    bookingId = null;
  });

  test("la ocupación cuenta las estadías finalizadas, en pantalla y en el CSV", async ({ page }) => {
    test.setTimeout(90_000);
    const db = admin();
    const { data: hotel } = await db.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;
    const { data: rooms } = await db
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order", { ascending: false });
    const activeRooms = rooms!.length;

    // Estadía ya finalizada: 1 habitación, las 2 noches del período.
    const code = `QA-REP-${Date.now()}`;
    const { data: booking, error } = await db
      .from("bookings")
      .insert({
        hotel_id: hotelId,
        code,
        check_in: FROM,
        check_out: "2020-02-12",
        status: "checked_out",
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
      room_id: rooms![0].id,
      check_in: FROM,
      check_out: "2020-02-12",
      price_cents: 0,
      status: "confirmed",
    });
    // Etapa 18: el porcentaje se muestra con coma decimal, como en la lámina.
    const expected = `${(100 / activeRooms).toFixed(1).replace(".", ",")}%`;

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/reports?from=${FROM}&to=${TO}`);
    await expect(page.getByRole("heading", { level: 1, name: "Reportes" })).toBeVisible();

    // Una sola tarjeta «Ocupación», con la estadía finalizada contada.
    await expect(page.getByText("Ocupación promedio")).toHaveCount(0);
    await expect(page.getByText("Tarifa media")).toHaveCount(0);
    const card = page.locator("div", { has: page.getByText("Ocupación", { exact: true }) }).filter({
      hasText: "Año anterior:",
    });
    await expect(card.first()).toContainText(expected);

    // La tabla por día (pestaña Ocupación, etapa 18) usa la misma cuenta; las fechas van DD/MM.
    await page.getByRole("link", { name: "Ocupación", exact: true }).click();
    const occupancyTable = page
      .locator("section", { has: page.getByRole("heading", { name: "Ocupación por día" }) })
      .getByRole("table");
    const row = occupancyTable.getByRole("row").filter({ hasText: "10/02" });
    await expect(row).toContainText(`${(100 / activeRooms).toFixed(0)}%`);

    // El CSV da la misma cifra que la pantalla.
    const csv = await page.request.get(
      `/api/reports/export?format=csv&hotelId=${hotelId}&from=${FROM}&to=${TO}`,
    );
    expect(csv.ok()).toBe(true);
    const text = await csv.text();
    expect(text).toContain(`${FROM},1,${activeRooms},${(100 / activeRooms).toFixed(0)}%`);
    expect(text).not.toContain("Tarifa media");
  });
});
