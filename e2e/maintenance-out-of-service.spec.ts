import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

function addDays(base: string, n: number) {
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

test("mantenimiento: fuera de servicio bloquea la habitación y se libera al resolver (D-187)", async ({ page }) => {
  test.setTimeout(90_000);
  const admin = serviceClient();
  const { data: hotel } = await admin.from("hotels").select("id, timezone").eq("slug", "demo-giraldilla").single();
  const hotelId = hotel!.id as string;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: hotel!.timezone ?? "UTC" }).format(new Date());
  const from = addDays(today, 330);
  const until = addDays(today, 333);
  const { data: room } = await admin
    .from("rooms")
    .select("id, code")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("code")
    .limit(1)
    .single();
  const description = `QA fuera de servicio ${Date.now()}`;

  try {
    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/maintenance`);
    await page.getByText("Nueva incidencia").click();

    const roomSearch = page.getByRole("combobox", { name: "Habitación de la incidencia" });
    await expect(async () => {
      await roomSearch.fill(room!.code);
      await expect(page.getByRole("button", { name: `Habitación ${room!.code}`, exact: true })).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 30_000 });
    await page.getByRole("button", { name: `Habitación ${room!.code}`, exact: true }).click();
    await page.fill('input[name="description"]', description);
    await page.check('input[name="outOfService"]');
    await page.fill('input[name="oosFrom"]', from);
    await page.fill('input[name="oosUntil"]', until);
    await page.getByRole("button", { name: "Registrar incidencia" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "fuera de servicio y bloqueada" })).toBeVisible({
      timeout: 30_000,
    });
    const row = page.locator("li", { hasText: description });
    await expect(row.getByTestId("oos-label")).toContainText(`${from} → ${until}`);

    const { data: blocks } = await admin
      .from("room_blocks")
      .select("id, check_in, check_out, reason")
      .eq("room_id", room!.id)
      .eq("check_in", from);
    expect(blocks).toHaveLength(1);
    expect(blocks![0]).toMatchObject({ check_out: until, reason: `Fuera de servicio: ${description}` });

    // Resolver: como todavía no empezó, el bloqueo se borra.
    await row.getByRole("button", { name: "En curso" }).click();
    await expect(page.locator("li", { hasText: description }).getByRole("button", { name: "Resolver" })).toBeVisible({
      timeout: 30_000,
    });
    await page.locator("li", { hasText: description }).getByRole("button", { name: "Resolver" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "quedó liberada" })).toBeVisible({ timeout: 30_000 });

    const { data: after } = await admin.from("room_blocks").select("id").eq("id", blocks![0].id);
    expect(after).toHaveLength(0);
  } finally {
    const { data: tickets } = await admin
      .from("maintenance_tickets")
      .select("id, room_block_id")
      .eq("hotel_id", hotelId)
      .eq("description", description);
    for (const t of tickets ?? []) {
      if (t.room_block_id) await admin.from("room_blocks").delete().eq("id", t.room_block_id);
      await admin.from("maintenance_tickets").delete().eq("id", t.id);
    }
  }
});
