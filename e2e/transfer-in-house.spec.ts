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

test("traslado por tramos desde una incidencia en una habitación ocupada (D-188)", async ({ page }) => {
  test.setTimeout(120_000);
  const admin = serviceClient();
  const { data: hotel } = await admin.from("hotels").select("id, timezone").eq("slug", "demo-giraldilla").single();
  const hotelId = hotel!.id as string;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: hotel!.timezone ?? "UTC" }).format(new Date());
  const from = addDays(today, -1);
  const to = addDays(today, 2);

  // Dos habitaciones libres de ayer a pasado mañana (sin reservas ni bloqueos).
  const [{ data: rooms }, { data: categories }, { data: busy }, { data: blocks }] = await Promise.all([
    admin
      .from("rooms")
      .select("id, code, clean_status, category_id")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("code"),
    admin.from("room_categories").select("id, name").eq("hotel_id", hotelId),
    admin
      .from("booking_rooms")
      .select("room_id")
      .eq("hotel_id", hotelId)
      .in("status", ["pending", "confirmed"])
      .lt("check_in", to)
      .gt("check_out", from),
    admin.from("room_blocks").select("room_id").eq("hotel_id", hotelId).lt("check_in", to).gt("check_out", from),
  ]);
  const taken = new Set([...(busy ?? []), ...(blocks ?? [])].map((r) => r.room_id));
  const free = (rooms ?? []).filter((r) => !taken.has(r.id));
  test.skip(free.length < 2, "No hay dos habitaciones libres en el demo para esta prueba");
  const [origin, target] = free;

  const stamp = Date.now();
  const { data: guest } = await admin
    .from("guests")
    .insert({ hotel_id: hotelId, full_name: `QA Traslado ${stamp}` })
    .select("id")
    .single();
  const { data: booking } = await admin
    .from("bookings")
    .insert({
      hotel_id: hotelId,
      code: `QA-TR-${stamp}`,
      guest_id: guest!.id,
      check_in: from,
      check_out: to,
      status: "checked_in",
      total_cents: 300000,
    })
    .select("id")
    .single();
  await admin.from("booking_rooms").insert({
    booking_id: booking!.id,
    hotel_id: hotelId,
    room_id: origin.id,
    check_in: from,
    check_out: to,
    price_cents: 300000,
  });
  const description = `QA filtración ${stamp}`;
  const { data: ticket } = await admin
    .from("maintenance_tickets")
    .insert({ hotel_id: hotelId, room_id: origin.id, description, priority: "high" })
    .select("id")
    .single();

  try {
    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/maintenance`);
    const row = page.locator("li", { hasText: description });
    await expect(row.getByTestId("occupied-room")).toBeVisible({ timeout: 30_000 });
    await row.getByRole("link", { name: "Trasladar huéspedes" }).click();

    await expect(page.getByRole("heading", { name: "Trasladar huéspedes" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('textarea[name="reason"]')).toHaveValue(`Mantenimiento: ${description}`);
    // M2: el destino se elige con el buscador (por tipo si la habitación tiene, si no por código).
    const targetCategory = (categories ?? []).find((c) => c.id === target.category_id);
    const picker = page.getByRole("combobox", { name: "Habitación destino" });
    await picker.click();
    await picker.fill(targetCategory?.name ?? target.code);
    await page.getByRole("button", { name: new RegExp(`Habitación ${target.code}`) }).click();
    await page.getByRole("button", { name: "Trasladar", exact: true }).click();

    await expect(page.getByText(`trasladada de la ${origin.code} a la ${target.code}`)).toBeVisible({
      timeout: 30_000,
    });

    const { data: lines } = await admin
      .from("booking_rooms")
      .select("room_id, check_in, check_out, price_cents")
      .eq("booking_id", booking!.id)
      .order("check_in");
    expect(lines).toEqual([
      { room_id: origin.id, check_in: from, check_out: today, price_cents: 100000 },
      { room_id: target.id, check_in: today, check_out: to, price_cents: 200000 },
    ]);
    const { data: audit } = await admin
      .from("audit_log")
      .select("detail")
      .eq("action", "transfer")
      .eq("entity_id", booking!.id)
      .single();
    expect((audit!.detail as { maintenance_ticket_id: string }).maintenance_ticket_id).toBe(ticket!.id);
  } finally {
    await admin.from("booking_rooms").delete().eq("booking_id", booking!.id);
    await admin.from("bookings").delete().eq("id", booking!.id);
    await admin.from("guests").delete().eq("id", guest!.id);
    await admin.from("maintenance_tickets").delete().eq("id", ticket!.id);
    await admin.from("rooms").update({ clean_status: origin.clean_status }).eq("id", origin.id);
  }
});
