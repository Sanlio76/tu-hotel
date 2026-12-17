import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

/**
 * Tarifas por cantidad de personas (Paquete 23, 0127): se crea una tarifa
 * «1-2 pers. $500 · 3 $650 · 4 $750» desde la pantalla, se aplica a una
 * habitación del demo y se reserva en el Panel y en la web con 2, 3 y 4
 * personas: lo mostrado es lo cobrado. Todo se deshace al terminar.
 */

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const PER_NIGHT: Record<number, number> = { 2: 50000, 3: 65000, 4: 75000 };
const BLOCK_REASON = "E2E tarifas por personas";

/** Lunes a miércoles, lejos de hoy: dos noches de semana. */
function weekdayStay(): { checkIn: string; checkOut: string } {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 60);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  const checkIn = d.toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + 2);
  return { checkIn, checkOut: d.toISOString().slice(0, 10) };
}

const money = (cents: number) => new RegExp((cents / 100).toLocaleString("es-AR").replace(".", "\\."));

let hotelId = "";
let rateName: string | null = null;
let roomId: string | null = null;
/** Habitación QA creada por el caso de ocupación cuando el demo no tiene una elegible. */
let createdOccupancyRoom = false;
let originalRoomTest: {
  rate_id: string | null;
  base_price_cents: number | null;
  extra_guest_cents: number | null;
} | null = null;
const bookingIds: string[] = [];
const emails: string[] = [];

async function removeBookings() {
  for (const id of bookingIds.splice(0)) {
    await admin.from("booking_rooms").delete().eq("booking_id", id);
    const { error } = await admin.from("bookings").delete().eq("id", id);
    if (error) await admin.from("bookings").update({ status: "cancelled" }).eq("id", id);
  }
}

test.afterEach(async () => {
  await removeBookings();
  if (roomId && createdOccupancyRoom) {
    await admin.from("rooms").delete().eq("id", roomId);
  } else if (roomId && originalRoomTest) {
    await admin.from("rooms").update(originalRoomTest).eq("id", roomId);
  } else if (roomId) {
    await admin.from("rooms").update({ rate_id: null }).eq("id", roomId);
  }
  createdOccupancyRoom = false;
  originalRoomTest = null;
  if (hotelId) await admin.from("room_blocks").delete().eq("hotel_id", hotelId).eq("reason", BLOCK_REASON);
  if (hotelId && rateName) {
    await admin
      .from("rates")
      .update({ archived_at: new Date().toISOString() })
      .eq("hotel_id", hotelId)
      .eq("name", rateName)
      .is("archived_at", null);
  }
  for (const email of emails.splice(0)) await admin.from("guests").delete().eq("email", email);
  roomId = null;
  rateName = null;
});

async function createOccupancyRate(page: Page, name: string) {
  await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas`);
  await page.getByRole("link", { name: "+ Nueva tarifa" }).click();
  const panel = page.getByRole("dialog", { name: "Nueva tarifa" });
  await panel.getByLabel("Nombre").fill(name);
  await panel.getByRole("radio", { name: "Precio según cantidad de personas" }).check();
  await panel.getByLabel("Tramo 1, desde (personas)").fill("1");
  await panel.getByLabel("Tramo 1, hasta (personas)").fill("2");
  await panel.getByLabel("Tramo 1, entre semana ($)").fill("500");
  await panel.getByRole("button", { name: "+ Agregar tramo" }).click();
  await panel.getByLabel("Tramo 2, entre semana ($)").fill("650");
  // Un hueco se avisa antes de guardar.
  await panel.getByLabel("Tramo 2, hasta (personas)").fill("4");
  await panel.getByLabel("Tramo 2, desde (personas)").fill("4");
  await expect(panel.getByRole("alert")).toContainText("Falta un tramo para 3 personas");
  await panel.getByLabel("Tramo 2, desde (personas)").fill("3");
  await panel.getByLabel("Tramo 2, hasta (personas)").fill("3");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await panel.getByRole("button", { name: "+ Agregar tramo" }).click();
  await panel.getByLabel("Tramo 3, entre semana ($)").fill("750");
  await panel.getByRole("button", { name: "Crear tarifa" }).click();
  await expect(page.getByText(`Tarifa «${name}» creada`)).toBeVisible({ timeout: 30_000 });
  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
  await expect(row).toContainText("1-2 pers. $500 · 3 $650 · 4 $750");
}

test.describe("tarifas por cantidad de personas (Paquete 23)", () => {
  test("M8: «Asignar automáticamente» elige la habitación libre más barata del tipo (precio propio respetado)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, currency")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id as string;
    const { checkIn, checkOut } = weekdayStay();

    // Dos habitaciones del mismo tipo: la A con precio propio caro y la B con
    // una tarifa de prueba barata. La automática debe elegir la B.
    const { data: roomRows } = await admin
      .from("rooms")
      .select("id, code, category_id, rate_id, base_price_cents, extra_guest_cents, room_categories!inner(name)")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .not("category_id", "is", null)
      .order("sort_order", { ascending: true });
    const byCategory = new Map<string, NonNullable<typeof roomRows>>();
    for (const r of roomRows ?? []) {
      const list = byCategory.get(r.category_id as string) ?? [];
      list.push(r);
      byCategory.set(r.category_id as string, list);
    }
    const pair = [...byCategory.values()].find((list) => list.length >= 2);
    test.skip(!pair, "El demo no tiene un tipo con dos habitaciones activas.");
    const [roomA, roomB] = pair!;
    const categoryName = (roomA.room_categories as unknown as { name: string }).name;
    const snapshots = [roomA, roomB].map((r) => ({
      id: r.id as string,
      rate_id: r.rate_id as string | null,
      base_price_cents: r.base_price_cents as number | null,
      extra_guest_cents: r.extra_guest_cents as number | null,
    }));
    roomId = roomB.id as string;
    const rateNameAuto = `QA Auto ${Date.now()}`;
    let rateIdAuto = "";
    const blockIds: string[] = [];
    try {
      for (const s of snapshots) {
        await admin
          .from("rooms")
          .update({ rate_id: null, base_price_cents: null, extra_guest_cents: null })
          .eq("id", s.id);
      }
      await admin.from("rooms").update({ base_price_cents: 90000, extra_guest_cents: 0 }).eq("id", snapshots[0].id);
      const { data: rate } = await admin
        .from("rates")
        .insert({
          hotel_id: hotelId,
          name: rateNameAuto,
          night_cents: 10000,
          extra_guest_cents: 0,
          currency: (hotel!.currency as string) ?? "ARS",
        })
        .select("id")
        .single();
      rateIdAuto = rate!.id as string;
      await admin.from("rooms").update({ rate_id: rateIdAuto }).eq("id", snapshots[1].id);

      const { data: promos } = await admin
        .from("promos")
        .select("id, promo_rates(rate_id)")
        .eq("hotel_id", hotelId)
        .is("archived_at", null);
      const exact =
        (promos ?? []).filter((p) => {
          const linked = (p.promo_rates ?? []) as Array<{ rate_id: string }>;
          return linked.length === 0 || linked.some((x) => x.rate_id === rateIdAuto);
        }).length === 0;

      await login(page, DEMO.owner.email, DEMO.owner.password);
      const email = `auto-panel-${Date.now()}@demo.local`;
      emails.push(email);
      await page.goto(`/dashboard/${hotelId}/bookings/new?checkIn=${checkIn}&checkOut=${checkOut}`);
      await page.locator('input[name="guestName"]').fill("QA Automática");
      await page.locator('input[name="guestEmail"]').fill(email);
      await page.getByRole("radio", { name: /Asignar automáticamente/ }).check();
      const picker = page.getByRole("combobox", { name: "Tipo de habitación" });
      await picker.click();
      await picker.fill(categoryName);
      await page.getByRole("button", { name: categoryName, exact: true }).click();
      await page.getByLabel("Adultos").fill("2");
      await expect(page.getByText(`Asignación automática: habitación ${snapshots[1].id ? (pair![1].code as string) : ""}`)).toBeVisible({
        timeout: 20_000,
      });
      const shown = page.getByTestId("new-booking-total");
      // B: $100/noche, persona extra = noche (extra 0) → 2 noches × $200 = $400.
      if (exact) await expect(shown).toHaveText(money(40000), { timeout: 20_000 });
      const shownText = (await shown.innerText()).trim();
      await page.getByRole("button", { name: "Crear reserva" }).click();
      await expect(page.getByText(/Reserva creada/)).toBeVisible({ timeout: 30_000 });
      const { data: booking } = await admin
        .from("bookings")
        .select("id, total_cents, guests!inner(email)")
        .eq("hotel_id", hotelId)
        .eq("guests.email", email)
        .single();
      bookingIds.push(booking!.id as string);
      expect(shownText).toMatch(money(booking!.total_cents as number));
      if (exact) expect(booking!.total_cents).toBe(40000);
      const { data: lines } = await admin
        .from("booking_rooms")
        .select("room_id")
        .eq("booking_id", booking!.id)
        .single();
      expect(lines!.room_id).toBe(snapshots[1].id);

      // Sin libres: la B quedó ocupada por la reserva recién creada; bloquear
      // todas las demás habitaciones activas del tipo.
      const { data: catRooms } = await admin
        .from("rooms")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("category_id", pair![0].category_id as string)
        .eq("status", "active");
      for (const r of catRooms ?? []) {
        if (r.id === snapshots[1].id) continue;
        const { data: block } = await admin
          .from("room_blocks")
          .insert({
            hotel_id: hotelId,
            room_id: r.id as string,
            check_in: checkIn,
            check_out: checkOut,
            reason: "QA auto sin libres",
          })
          .select("id")
          .single();
        blockIds.push(block!.id as string);
      }
      const email2 = `auto-panel-2-${Date.now()}@demo.local`;
      emails.push(email2);
      await page.goto(`/dashboard/${hotelId}/bookings/new?checkIn=${checkIn}&checkOut=${checkOut}`);
      await page.locator('input[name="guestName"]').fill("QA Automática Dos");
      await page.locator('input[name="guestEmail"]').fill(email2);
      await page.getByRole("radio", { name: /Asignar automáticamente/ }).check();
      const picker2 = page.getByRole("combobox", { name: "Tipo de habitación" });
      await picker2.click();
      await picker2.fill(categoryName);
      await page.getByRole("button", { name: categoryName, exact: true }).click();
      await expect(
        page.getByText("No hay habitaciones libres de ese tipo para esas fechas."),
      ).toBeVisible({ timeout: 20_000 });
    } finally {
      if (blockIds.length > 0) await admin.from("room_blocks").delete().in("id", blockIds);
      // Primero deslinkar las habitaciones (si la tarifa se borra antes, la FK
      // lo impide y el error de supabase-js se perdía en silencio, dejando la
      // tarifa QA activa). Y fallar visible si aun así no se puede borrar.
      for (const s of snapshots) {
        await admin
          .from("rooms")
          .update({
            rate_id: s.rate_id,
            base_price_cents: s.base_price_cents,
            extra_guest_cents: s.extra_guest_cents,
          })
          .eq("id", s.id);
      }
      roomId = null;
      if (rateIdAuto) {
        const { data: deleted, error: deleteError } = await admin
          .from("rates")
          .delete()
          .eq("id", rateIdAuto)
          .select("id");
        if (deleteError) {
          throw new Error(`No se pudo borrar la tarifa de prueba ${rateIdAuto}: ${deleteError.message}`);
        }
        expect(deleted).toHaveLength(1);
      }
    }
  });

  test("M6: «Nueva reserva» suma los extras de la tarifa de prueba en lo mostrado y lo cobrado", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    hotelId = hotel!.id as string;
    const { data: room } = await admin
      .from("rooms")
      .select("id, code, category_id, rate_id, base_price_cents, extra_guest_cents")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();
    test.skip(!room, "El demo no tiene una habitación activa para esta prueba.");
    // Snapshot + limpieza (el demo ya no tiene habitaciones sin tarifa propia):
    // se restaura en afterEach, como en rates.spec.ts.
    originalRoomTest = {
      rate_id: room!.rate_id as string | null,
      base_price_cents: room!.base_price_cents as number | null,
      extra_guest_cents: room!.extra_guest_cents as number | null,
    };
    await admin
      .from("rooms")
      .update({ rate_id: null, base_price_cents: null, extra_guest_cents: null })
      .eq("id", room!.id);
    const { checkIn, checkOut } = weekdayStay();

    await login(page, DEMO.owner.email, DEMO.owner.password);
    rateName = `QA Extras Panel ${Date.now()}`;
    let rateId = "";
    try {
      await createOccupancyRate(page, rateName);
      const { data: rate } = await admin
        .from("rates")
        .select("id, currency")
        .eq("hotel_id", hotelId)
        .eq("name", rateName)
        .is("archived_at", null)
        .single();
      rateId = rate!.id as string;
      roomId = room!.id as string;
      await admin.from("rooms").update({ rate_id: rateId }).eq("id", roomId);
      // Extras sobre la tarifa de prueba (se borran al terminar).
      const { error: extrasError } = await admin.from("rate_extras").insert([
        {
          hotel_id: hotelId,
          rate_id: rateId,
          name: "Bandeja QA",
          amount_cents: 10000,
          currency: rate!.currency as string,
          mode: "per_stay",
        },
        {
          hotel_id: hotelId,
          rate_id: rateId,
          name: "Limpieza QA",
          amount_cents: 20000,
          currency: rate!.currency as string,
          mode: "per_night",
        },
      ]);
      expect(extrasError).toBeNull();

      // Promo que pudiera aplicar a esta tarifa (sin restricción por tarifa o ligada a ella).
      const { data: promos } = await admin
        .from("promos")
        .select("id, promo_rates(rate_id)")
        .eq("hotel_id", hotelId)
        .is("archived_at", null);
      const exact =
        (promos ?? []).filter((p) => {
          const linked = (p.promo_rates ?? []) as Array<{ rate_id: string }>;
          return linked.length === 0 || linked.some((x) => x.rate_id === rateId);
        }).length === 0;

      const email = `extras-panel-${Date.now()}@demo.local`;
      emails.push(email);
      await page.goto(`/dashboard/${hotelId}/bookings/new?roomId=${roomId}&checkIn=${checkIn}&checkOut=${checkOut}`);
      await page.locator('input[name="guestName"]').fill("QA Extras Panel");
      await page.locator('input[name="guestEmail"]').fill(email);
      await page.getByLabel("Adultos").fill("2");
      const shown = page.getByTestId("new-booking-total");
      // 2 noches tramo 1-2 ($500/noche) + bandeja $100 una vez + limpieza $200 x2 = $1.500.
      if (exact) await expect(shown).toHaveText(money(150000), { timeout: 20_000 });
      const shownText = (await shown.innerText()).trim();
      if (exact) {
        // M7: detalle noche por noche + extras por modo, y mensaje claro sin tramo.
        await expect(page.getByText("Detalle del precio")).toBeVisible();
        await expect(page.getByText(/1-2 pers\./).first()).toBeVisible();
        await expect(page.getByText(/Extras por estadía/)).toBeVisible();
        await expect(page.getByText(/Extras por noche/)).toBeVisible();
        await page.getByLabel("Adultos").fill("5");
        await expect(
          page.getByText("La tarifa no tiene precio para esa cantidad de personas."),
        ).toBeVisible({ timeout: 20_000 });
        await page.getByLabel("Adultos").fill("2");
        await expect(shown).toHaveText(money(150000), { timeout: 20_000 });
      }
      await page.getByRole("button", { name: "Crear reserva" }).click();
      await expect(page.getByText("Reserva creada")).toBeVisible({ timeout: 30_000 });
      const { data: booking } = await admin
        .from("bookings")
        .select("id, total_cents, guests!inner(email)")
        .eq("hotel_id", hotelId)
        .eq("guests.email", email)
        .single();
      bookingIds.push(booking!.id as string);
      expect(shownText).toMatch(money(booking!.total_cents as number));
      if (exact) expect(booking!.total_cents).toBe(150000);
    } finally {
      if (rateId) await admin.from("rate_extras").delete().eq("rate_id", rateId);
    }
  });

  test("Panel y web cobran el tramo de 2, 3 y 4 personas; lo mostrado es lo cobrado", async ({ page }) => {
    test.setTimeout(300_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    hotelId = hotel!.id as string;

    // Una habitación activa sin precio propio ni tarifa propia, en un tipo con lugar para 4.
    // Si el demo no tiene ninguna (todas con tarifa asignada), se crea una QA temporal.
    let { data: room } = await admin
      .from("rooms")
      .select("id, code, category_id, room_categories!inner(max_occupancy)")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .is("base_price_cents", null)
      .is("extra_guest_cents", null)
      .is("rate_id", null)
      .gte("room_categories.max_occupancy", 4)
      .order("sort_order")
      .limit(1)
      .single();
    if (!room) {
      const { data: category } = await admin
        .from("room_categories")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("status", "active")
        .gte("max_occupancy", 4)
        .order("sort_order")
        .limit(1)
        .single();
      test.skip(!category, "El demo no tiene un tipo con lugar para 4 personas.");
      const code = `QA${String(Date.now()).slice(-6)}`;
      const { data: created, error } = await admin
        .from("rooms")
        .insert({ hotel_id: hotelId, category_id: category!.id, code, sort_order: 999 })
        .select("id, code, category_id")
        .single();
      expect(error).toBeNull();
      expect(created).toBeTruthy();
      createdOccupancyRoom = true;
      room = { ...created!, room_categories: { max_occupancy: 4 } } as unknown as typeof room;
    }
    const { checkIn, checkOut } = weekdayStay();

    // Sin promos vigentes para esas fechas, el total es el del tramo.
    const { data: promos } = await admin
      .from("promos")
      .select("id")
      .eq("hotel_id", hotelId)
      .is("archived_at", null);
    const exact = (promos ?? []).length === 0;

    await login(page, DEMO.owner.email, DEMO.owner.password);
    rateName = `QA Por personas ${Date.now()}`;
    await createOccupancyRate(page, rateName);
    const { data: rate } = await admin
      .from("rates")
      .select("id, pricing_mode, night_cents")
      .eq("hotel_id", hotelId)
      .eq("name", rateName)
      .is("archived_at", null)
      .single();
    expect(rate).toMatchObject({ pricing_mode: "by_occupancy", night_cents: 50000 });
    roomId = room!.id as string;
    await admin.from("rooms").update({ rate_id: rate!.id }).eq("id", roomId);

    // Panel: «Nueva reserva» con 2, 3 y 4 adultos.
    for (const adults of [2, 3, 4]) {
      const email = `occ-panel-${adults}-${Date.now()}@demo.local`;
      emails.push(email);
      await page.goto(`/dashboard/${hotelId}/bookings/new?roomId=${roomId}&checkIn=${checkIn}&checkOut=${checkOut}`);
      await page.locator('input[name="guestName"]').fill(`QA Personas ${adults}`);
      await page.locator('input[name="guestEmail"]').fill(email);
      await page.getByLabel("Adultos").fill(String(adults));
      const shown = page.getByTestId("new-booking-total");
      if (exact) await expect(shown).toHaveText(money(2 * PER_NIGHT[adults]), { timeout: 20_000 });
      const shownText = (await shown.innerText()).trim();
      await page.getByRole("button", { name: "Crear reserva" }).click();
      await expect(page.getByText("Reserva creada")).toBeVisible({ timeout: 30_000 });
      const { data: booking } = await admin
        .from("bookings")
        .select("id, total_cents, priced_by_guests, guests!inner(email)")
        .eq("hotel_id", hotelId)
        .eq("guests.email", email)
        .single();
      bookingIds.push(booking!.id as string);
      expect(shownText).toMatch(money(booking!.total_cents as number));
      expect(booking!.priced_by_guests).toBe(true);
      if (exact) expect(booking!.total_cents).toBe(2 * PER_NIGHT[adults]);
      await removeBookings();
    }

    // Web: las demás habitaciones del tipo bloqueadas, así se asigna esta.
    const { data: others } = await admin
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("category_id", room!.category_id)
      .eq("status", "active")
      .neq("id", roomId);
    if ((others ?? []).length > 0) {
      await admin.from("room_blocks").insert(
        (others ?? []).map((r) => ({
          hotel_id: hotelId,
          room_id: (r as { id: string }).id,
          check_in: checkIn,
          check_out: checkOut,
          reason: BLOCK_REASON,
        })),
      );
    }
    for (const adults of [2, 3, 4]) {
      const email = `occ-web-${adults}-${Date.now()}@demo.local`;
      emails.push(email);
      await page.goto(
        `/h/demo-giraldilla/reservar?checkin=${checkIn}&checkout=${checkOut}&category=${room!.category_id}`,
      );
      // La tarifa está en la habitación, no en el tipo: el texto de tramos sale de la
      // tarifa del tipo (D-204), pero el total es el de la habitación que se asigna.
      await page.fill('input[name="guestName"]', `QA Web ${adults}`);
      await page.fill('input[name="guestEmail"]', email);
      await page.fill('input[name="adults"]', String(adults));
      const shown = page.getByTestId("web-booking-total");
      if (exact) await expect(shown).toHaveText(money(2 * PER_NIGHT[adults]));
      const shownText = (await shown.innerText()).trim();
      await page.getByRole("button", { name: "Enviar solicitud" }).click();
      await expect(page.getByText("Solicitud recibida")).toBeVisible({ timeout: 30_000 });
      const { data: booking } = await admin
        .from("bookings")
        .select("id, total_cents, guests!inner(email)")
        .eq("hotel_id", hotelId)
        .eq("guests.email", email)
        .single();
      bookingIds.push(booking!.id as string);
      expect(shownText).toMatch(money(booking!.total_cents as number));
      if (exact) expect(booking!.total_cents).toBe(2 * PER_NIGHT[adults]);
      await removeBookings();
    }
  });
});
