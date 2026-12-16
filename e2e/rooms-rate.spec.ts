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

let roomId: string | null = null;
let rateId: string | null = null;
let createdRoom = false;

test.afterEach(async () => {
  // Limpieza siempre: la habitación vuelve a la tarifa de su tipo y la tarifa de prueba se archiva.
  if (roomId && createdRoom) await admin.from("rooms").delete().eq("id", roomId);
  else if (roomId) await admin.from("rooms").update({ rate_id: null }).eq("id", roomId);
  if (rateId) await admin.from("rates").update({ archived_at: new Date().toISOString() }).eq("id", rateId);
  roomId = null;
  rateId = null;
  createdRoom = false;
});

test.describe("cuánto cobra una habitación, desde su panel (D-203, Paquete 20)", () => {
  test("elegir «Otra tarifa» cambia el precio que cobra, queda auditado y se vuelve al del tipo", async ({ page }) => {
    test.setTimeout(90_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;

    let { data: room } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .not("category_id", "is", null)
      .is("base_price_cents", null)
      .is("rate_id", null)
      .order("sort_order", { ascending: false })
      .limit(1)
      .single();
    if (!room) {
      const { data: category } = await admin
        .from("room_categories")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("status", "active")
        .order("sort_order")
        .limit(1)
        .single();
      expect(category).toBeTruthy();
      const code = `QA${String(Date.now()).slice(-6)}`;
      const { data: created, error } = await admin
        .from("rooms")
        .insert({ hotel_id: hotelId, category_id: category!.id, code, sort_order: 999 })
        .select("id, code")
        .single();
      expect(error).toBeNull();
      expect(created).toBeTruthy();
      room = created;
      createdRoom = true;
    }
    roomId = room!.id;

    // Tarifa ya creada (en la pestaña Tarifas), sin uso.
    const name = `QA Tarifa Hab ${Date.now()}`;
    const { data: rate } = await admin
      .from("rates")
      .insert({ hotel_id: hotelId, name, night_cents: 2_345_600, extra_guest_cents: 0, currency: "ARS" })
      .select("id")
      .single();
    rateId = rate!.id;

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);
    const roomLink = page.getByRole("link", { name: `Habitación ${room!.code}`, exact: true });
    await expect(page.getByRole("row").filter({ has: roomLink })).toContainText("del tipo");

    await roomLink.click();
    const panel = page.getByRole("dialog", { name: `Habitación ${room!.code}` });
    await expect(panel.getByRole("radio", { name: /El precio de su tipo/ })).toBeChecked();
    await expect(panel.getByTestId("room-charge")).toContainText("la de su tipo");

    await panel.getByRole("radio", { name: /Otra tarifa/ }).check();
    await panel.getByRole("combobox", { name: `Tarifa de la habitación ${room!.code}` }).click();
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await panel.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Habitación actualizada, con su nueva tarifa")).toBeVisible();
    await expect(page.getByRole("row").filter({ has: roomLink })).toContainText(`tarifa ${name}`);

    await roomLink.click();
    await expect(panel.getByRole("radio", { name: /Otra tarifa/ })).toBeChecked();
    await expect(panel.getByTestId("room-charge")).toContainText(/Hoy cobra \$\s?23\.456 por noche/);
    await expect(panel.getByTestId("room-charge")).toContainText(`tarifa ${name}`);

    // En la base, la habitación quedó con esa tarifa y su tipo.
    const { data: saved } = await admin.from("rooms").select("rate_id, category_id").eq("id", roomId).single();
    expect(saved).toMatchObject({ rate_id: rateId });
    expect(saved!.category_id).toBeTruthy();

    // Auditado: quién, cuándo, tarifa anterior y nueva.
    const { data: audit } = await admin
      .from("audit_log")
      .select("actor_user_id, created_at, detail")
      .eq("hotel_id", hotelId)
      .eq("entity", "rate")
      .eq("action", "assign")
      .order("id", { ascending: false })
      .limit(1)
      .single();
    expect(audit!.actor_user_id).toBeTruthy();
    expect(audit!.detail).toMatchObject({ rate_id: rateId, rate_name: name });
    expect((audit!.detail as { rooms: Array<{ id: string }> }).rooms[0].id).toBe(roomId);

    // Volver al precio de su tipo.
    await panel.getByRole("radio", { name: /El precio de su tipo/ }).check();
    await panel.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("row").filter({ has: roomLink })).toContainText("del tipo");
    await expect
      .poll(async () => (await admin.from("rooms").select("rate_id").eq("id", roomId).single()).data!.rate_id)
      .toBeNull();
  });
});

test.describe("panel del tipo de habitación (Paquete 20)", () => {
  test("el monto se cambia en Tarifas: el panel del tipo no tiene precio aparte", async ({ page }) => {
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;
    const { data: cat } = await admin
      .from("room_categories")
      .select("id, name, rate_id, default_occupancy, max_occupancy")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();
    const { data: rate } = await admin.from("rates").select("name").eq("id", cat!.rate_id).single();

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tipos`);
    await expect(page.getByTestId("category-charge").first()).toBeVisible();
    await page.getByRole("link", { name: `Tipo ${cat!.name}`, exact: true }).click();

    const panel = page.getByRole("dialog", { name: cat!.name });
    await expect(panel.getByRole("group", { name: "Personas, desde / hasta" })).toBeVisible();
    await expect(panel.getByLabel("Desde", { exact: true })).toHaveValue(String(cat!.default_occupancy));
    await expect(panel.getByLabel("Hasta", { exact: true })).toHaveValue(String(cat!.max_occupancy));
    await expect(panel.getByLabel("Precio del tipo por noche ($)")).toHaveCount(0);
    await expect(panel.getByTestId("category-panel-charge")).toContainText(rate!.name);

    // El enlace lleva al panel de su tarifa, en la pestaña Tarifas.
    await panel.getByRole("link", { name: /Cambiar el monto/ }).click();
    await expect(page).toHaveURL(/tab=tarifas/);
    await expect(page.getByRole("dialog", { name: rate!.name })).toBeVisible();
  });
});
