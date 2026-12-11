import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PASSWORD = process.env.E2E_HOTEL_ADMIN_PASSWORD ?? "";
const EDITOR_EMAIL =
  process.env.E2E_EDITOR_EMAIL ?? "e2e-editor@lagiraldilla.local";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

test.describe("agenda: estadísticas del editor (Parte E)", () => {
  test("el editor ve totales por evento sin nombres de hoteles", async ({ page }) => {
    test.setTimeout(180_000);
    test.skip(!PASSWORD, "falta E2E_HOTEL_ADMIN_PASSWORD");

    const admin = serviceClient();
    const { data: organizer } = await admin
      .from("agenda_organizers")
      .select("id")
      .eq("name", "E2E Municipalidad")
      .single();
    const { data: demoHotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    expect(organizer && demoHotel).toBeTruthy();

    const stamp = Date.now();
    const { data: tempHotel } = await admin
      .from("hotels")
      .insert({
        slug: `e2e-agenda-stats-${stamp}`,
        name: `Hotel Stats Secreto ${stamp}`,
        city: "chascomus",
        status: "active",
        published: true,
      })
      .select("id, name")
      .single();

    const { data: event } = await admin
      .from("agenda_events")
      .insert({
        organizer_id: organizer!.id,
        city: "chascomus",
        title: `Stats E2E ${stamp}`,
        summary: "Resumen E2E",
        description: "Descripción E2E.",
        category: "cultura",
        venue_name: "Plaza E2E",
        status: "published",
        published_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    const eventId = event!.id as string;

    const today = new Date().toISOString().slice(0, 10);
    await admin.from("agenda_event_stats").insert([
      {
        event_id: eventId,
        hotel_id: demoHotel!.id,
        day: today,
        views: 3,
        detail_opens: 2,
        calendar_adds: 1,
        shares: 1,
        kiosk_views: 4,
      },
      {
        event_id: eventId,
        hotel_id: tempHotel!.id,
        day: today,
        views: 2,
        detail_opens: 1,
        calendar_adds: 0,
        shares: 2,
        kiosk_views: 0,
      },
    ]);

    try {
      await page.goto("/login");
      await page.fill("#email", EDITOR_EMAIL);
      await page.fill("#password", PASSWORD);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.waitForURL(/\/editor\//, { timeout: 30000 });

      await page.goto(`/editor/estadisticas?event=${eventId}`);
      await expect(page.getByText("Hoteles donde se mostró")).toBeVisible({
        timeout: 30000,
      });
      await expect(page.getByText("5 vistas")).toBeVisible();
      await expect(page.getByText("3 aperturas")).toBeVisible();

      const body = await page.locator("body").innerText();
      // Nunca nombres de hoteles: ni el demo ni el temporal aparecen.
      expect(body).not.toContain(tempHotel!.name);
      expect(body).not.toContain("demo-giraldilla");
    } finally {
      await admin.from("agenda_event_stats").delete().eq("event_id", eventId);
      await admin.from("agenda_events").delete().eq("id", eventId);
      await admin.from("hotels").delete().eq("id", tempHotel!.id);
    }
  });
});
