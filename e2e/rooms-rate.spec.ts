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

test.afterEach(async () => {
  // Limpieza siempre: la habitación vuelve a la tarifa de su tipo y la tarifa de prueba se archiva.
  if (roomId) await admin.from("rooms").update({ rate_id: null }).eq("id", roomId);
  if (rateId) await admin.from("rates").update({ archived_at: new Date().toISOString() }).eq("id", rateId);
  roomId = null;
  rateId = null;
});

test.describe("tarifa desde Habitaciones (D-203)", () => {
  test("elegir una tarifa al editar la habitación cambia el precio que cobra y queda auditado", async ({ page }) => {
    test.setTimeout(90_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;

    const { data: room } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .is("base_price_cents", null)
      .is("rate_id", null)
      .order("sort_order", { ascending: false })
      .limit(1)
      .single();
    roomId = room!.id;

    // Tarifa ya creada (en el módulo Tarifas), sin uso.
    const name = `QA Tarifa Hab ${Date.now()}`;
    const { data: rate } = await admin
      .from("rates")
      .insert({ hotel_id: hotelId, name, night_cents: 2_345_600, extra_guest_cents: 0, currency: "ARS" })
      .select("id")
      .single();
    rateId = rate!.id;

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?q=${encodeURIComponent(room!.code)}`);
    const item = page.getByRole("listitem").filter({ has: page.getByText("Editar habitación") }).filter({
      hasText: room!.code,
    });
    await expect(item.getByTestId("room-charge")).toContainText("heredada del tipo");

    await item.getByText("Editar habitación").click();
    // Ayuda del precio especial: el precio de la tarifa, no la palabra «Tarifa».
    await expect(item.getByText(/^Vacío = \$.* por noche, tarifa /).first()).toBeVisible();

    await item.getByRole("combobox", { name: `Tarifa de la habitación ${room!.code}` }).click();
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await item.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Habitación actualizada, con su nueva tarifa")).toBeVisible();

    const after = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Editar habitación") })
      .filter({ hasText: room!.code });
    await expect(after.getByTestId("room-charge")).toContainText(/Hoy cobra \$\s?23\.456 por noche/);
    await expect(after.getByTestId("room-charge")).toContainText(`tarifa ${name}, elegida para esta habitación`);

    // En la base, la habitación quedó con esa tarifa (la línea de arriba sale de room_effective_price).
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

    // Volver a la de su tipo.
    await after.getByText("Editar habitación").click();
    await after.getByRole("combobox", { name: `Tarifa de la habitación ${room!.code}` }).click();
    await page.getByRole("option", { name: "La de su tipo" }).click();
    await after.getByRole("button", { name: "Guardar cambios" }).click();
    // El aviso es el mismo que el del primer guardado: se espera el cambio en la línea de precio.
    await expect(
      page.getByRole("listitem").filter({ has: page.getByText("Editar habitación") }).filter({ hasText: room!.code })
        .getByTestId("room-charge"),
    ).toContainText("heredada del tipo");
    const { data: back } = await admin.from("rooms").select("rate_id").eq("id", roomId).single();
    expect(back!.rate_id).toBeNull();
  });
});

test.describe("precio escrito en el tipo de habitación (D-205)", () => {
  let categoryId: string | null = null;
  let original: { rate_id: string; base_price_cents: number; extra_guest_cents: number } | null = null;
  let sharedRateId: string | null = null;

  test.afterEach(async () => {
    // Restaura el tipo (tarifa y precios; el disparador sincroniza su tarifa propia) y archiva la de prueba.
    if (categoryId && original) await admin.from("room_categories").update(original).eq("id", categoryId);
    if (sharedRateId) {
      await admin.from("rates").update({ archived_at: new Date().toISOString() }).eq("id", sharedRateId);
    }
    categoryId = null;
    original = null;
    sharedRateId = null;
  });

  test("con una tarifa compartida, escribir un precio le da al tipo su propia tarifa sin tocar la compartida", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;
    const { data: cat } = await admin
      .from("room_categories")
      .select("id, name, rate_id, base_price_cents, extra_guest_cents")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();
    categoryId = cat!.id;
    original = {
      rate_id: cat!.rate_id,
      base_price_cents: cat!.base_price_cents,
      extra_guest_cents: cat!.extra_guest_cents,
    };

    // Tarifa compartida de prueba, asignada al tipo como si se hubiera elegido en el selector.
    const name = `QA Compartida ${Date.now()}`;
    const { data: rate } = await admin
      .from("rates")
      .insert({ hotel_id: hotelId, name, night_cents: 4_444_400, extra_guest_cents: 0, currency: "ARS" })
      .select("id")
      .single();
    sharedRateId = rate!.id;
    await admin.from("room_categories").update({ rate_id: sharedRateId }).eq("id", categoryId);

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms`);
    const item = page.getByRole("listitem").filter({ has: page.getByText("Editar tipo") }).filter({
      hasText: cat!.name,
    });
    await expect(item.getByTestId("category-charge")).toContainText(`tarifa ${name}`);

    await item.getByText("Editar tipo").click();
    await expect(item.getByText(`Vacío = sigue con la tarifa ${name}`)).toBeVisible();
    await item.getByLabel("Precio del tipo por noche ($)").fill("55555");
    await item.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("con su propia tarifa a ese precio")).toBeVisible();

    const after = page.getByRole("listitem").filter({ has: page.getByText("Editar tipo") }).filter({
      hasText: cat!.name,
    });
    await expect(after.getByTestId("category-charge")).toContainText(/Hoy cobra \$\s?55\.555 por noche/);

    const { data: saved } = await admin.from("room_categories").select("rate_id").eq("id", categoryId).single();
    const { data: own } = await admin
      .from("rates")
      .select("night_cents, is_auto, auto_category_id")
      .eq("id", saved!.rate_id)
      .single();
    expect(own).toMatchObject({ night_cents: 5_555_500, is_auto: true, auto_category_id: categoryId });
    const { data: sharedNow } = await admin.from("rates").select("night_cents").eq("id", sharedRateId).single();
    expect(sharedNow!.night_cents).toBe(4_444_400);
  });
});
