import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asAnon,
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

/** Tarifas, etapa 1 (0117, D-199, E.129). */

let client: Client;
let hotelId: string;
let otherHotelId: string;
let categoryId: string;
let otherCategoryId: string;
let roomPlain: string; // sin precio propio ni tarifa propia
let roomOwn: string; // precio propio por noche
let roomGroupA: string; // recibe una tarifa de grupo
let roomGroupB: string; // tarifa de grupo + persona extra propia
let otherRoom: string;

const ADMIN = "d1111111-1111-4111-8111-111111111111";
const RECEP = "d2222222-2222-4222-8222-222222222222";
const OTHER = "d3333333-3333-4333-8333-333333333333";

async function createUser(id: string, email: string) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [id],
  );
}

async function insertRoom(
  hotel: string,
  category: string,
  code: string,
  extra = "",
  values: unknown[] = [],
): Promise<string> {
  const cols = extra ? `, ${extra}` : "";
  const params = values.map((_, i) => `, $${i + 4}`).join("");
  const { rows } = await client.query<{ id: string }>(
    `insert into public.rooms (hotel_id, category_id, code${cols})
     values ($1, $2, $3${params}) returning id`,
    [hotel, category, code, ...values],
  );
  return rows[0].id;
}

async function effective(roomId: string) {
  const { rows } = await client.query<{
    night_cents: number;
    extra_guest_cents: number;
    rate_id: string | null;
    source: string;
  }>("select * from public.room_effective_price($1)", [roomId]);
  return rows[0];
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "rates-admin@demo.local");
  await createUser(RECEP, "rates-recep@demo.local");
  await createUser(OTHER, "rates-other@demo.local");

  hotelId = await createHotel(client, "rates-hotel", "Hotel Tarifas");
  otherHotelId = await createHotel(client, "rates-otro", "Hotel Tarifas Otro");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  await addMember(client, otherHotelId, OTHER, "hotel_admin");

  categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 10000, 3000, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  otherCategoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 9000, 4) returning id`,
      [otherHotelId],
    )
  ).rows[0].id;

  roomPlain = await insertRoom(hotelId, categoryId, "T-101");
  roomOwn = await insertRoom(hotelId, categoryId, "T-102", "base_price_cents", [15000]);
  roomGroupA = await insertRoom(hotelId, categoryId, "T-103");
  roomGroupB = await insertRoom(hotelId, categoryId, "T-104", "extra_guest_cents", [500]);
  otherRoom = await insertRoom(otherHotelId, otherCategoryId, "O-101");
});

afterAll(async () => {
  if (!client) return;
  // audit_log no se borra (y frena el borrado del hotel): la base de pruebas es efímera.
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelId, otherHotelId],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, RECEP, OTHER],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER]]);
  await client.end();
});

describe("tarifas (0117)", () => {
  it("una categoría nueva recibe su tarifa automática con los mismos precios", async () => {
    const { rows } = await client.query(
      `select r.name, r.night_cents, r.extra_guest_cents, r.is_auto, r.currency
       from public.room_categories c join public.rates r on r.id = c.rate_id
       where c.id = $1`,
      [categoryId],
    );
    expect(rows[0]).toMatchObject({
      name: "Tarifa Doble",
      night_cents: 10000,
      extra_guest_cents: 3000,
      is_auto: true,
      currency: "ARS",
    });
  });

  it("el precio sigue siendo el de antes: categoría o precio propio", async () => {
    expect(await effective(roomPlain)).toMatchObject({
      night_cents: 10000,
      extra_guest_cents: 3000,
      source: "category_rate",
    });
    const own = await effective(roomOwn);
    expect(own).toMatchObject({ night_cents: 15000, extra_guest_cents: 3000, source: "room" });
    expect(own.rate_id).toBeNull();
  });

  it("Recepción ve las tarifas pero no las cambia", async () => {
    const seen = await asUser(RECEP, async (c) =>
      (await c.query("select id from public.rates where hotel_id = $1", [hotelId])).rowCount,
    );
    expect(seen).toBeGreaterThan(0);
    const code = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query("select public.create_rate($1, 'Recepción', 1000, 0)", [hotelId]),
      ),
    );
    expect(code).toBe("42501");
    const own = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query("select public.set_room_prices($1, 1, null)", [roomPlain]),
      ),
    );
    expect(own).toBe("42501");
  });

  it("tarifa de grupo: se asigna a dos habitaciones y gana sobre la de la categoría", async () => {
    const rateId = await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        "select public.create_rate($1, 'Vista al mar', 20000, 0) as id",
        [hotelId],
      );
      await c.query("select public.assign_rate($1, $2, '{}', $3::uuid[])", [
        hotelId,
        rows[0].id,
        [roomGroupA, roomGroupB],
      ]);
      return rows[0].id;
    });

    expect(await effective(roomGroupA)).toMatchObject({
      night_cents: 20000,
      extra_guest_cents: 0,
      rate_id: rateId,
      source: "room_rate",
    });
    // La persona extra propia de la habitación sigue ganando, campo por campo.
    expect(await effective(roomGroupB)).toMatchObject({
      night_cents: 20000,
      extra_guest_cents: 500,
      source: "room",
    });

    const audit = await client.query(
      "select action from public.audit_log where entity = 'rate' and hotel_id = $1 order by id",
      [hotelId],
    );
    expect(audit.rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(["create", "assign"]),
    );
  });

  it("una reserva del panel cobra la tarifa y la registra; las hechas no cambian", async () => {
    const bookingId = await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `select public.create_booking($1, '2099-03-01', '2099-03-03', $2::uuid[],
           p_guest_name => 'Huésped Tarifa') as id`,
        [hotelId, [roomGroupA]],
      );
      return rows[0].id;
    });
    const line = await client.query(
      "select price_cents, rate_id from public.booking_rooms where booking_id = $1",
      [bookingId],
    );
    expect(line.rows[0].price_cents).toBe(40000);
    expect(line.rows[0].rate_id).not.toBeNull();

    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.update_rate($1, 'Vista al mar', 25000, 0)", [line.rows[0].rate_id]),
    );
    const after = await client.query(
      "select price_cents from public.booking_rooms where booking_id = $1",
      [bookingId],
    );
    expect(after.rows[0].price_cents).toBe(40000);
    expect((await effective(roomGroupA)).night_cents).toBe(25000);
  });

  it("convivencia: cambiar el precio de la categoría actualiza su tarifa automática y viceversa", async () => {
    await client.query(
      "update public.room_categories set base_price_cents = 11000 where id = $1",
      [categoryId],
    );
    expect((await effective(roomPlain)).night_cents).toBe(11000);

    const autoRate = (
      await client.query<{ rate_id: string }>(
        "select rate_id from public.room_categories where id = $1",
        [categoryId],
      )
    ).rows[0].rate_id;
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.update_rate($1, 'Tarifa Doble', 12000, 3000)", [autoRate]),
    );
    const cat = await client.query(
      "select base_price_cents from public.room_categories where id = $1",
      [categoryId],
    );
    expect(cat.rows[0].base_price_cents).toBe(12000);
    expect((await effective(roomPlain)).night_cents).toBe(12000);
  });

  it("no se archiva una tarifa en uso; quitada de las habitaciones, sí", async () => {
    const rateId = (
      await client.query<{ rate_id: string }>("select rate_id from public.rooms where id = $1", [
        roomGroupA,
      ])
    ).rows[0].rate_id;
    const inUse = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) => c.query("select public.archive_rate($1)", [rateId])),
    );
    expect(inUse).toBe("23514");

    await asUserCommitting(ADMIN, async (c) => {
      await c.query("select public.assign_rate($1, null, '{}', $2::uuid[])", [
        hotelId,
        [roomGroupA, roomGroupB],
      ]);
      await c.query("select public.archive_rate($1)", [rateId]);
    });
    expect((await effective(roomGroupA)).source).toBe("category_rate");
    const archived = await client.query("select archived_at from public.rates where id = $1", [
      rateId,
    ]);
    expect(archived.rows[0].archived_at).not.toBeNull();
  });

  it("una categoría no se queda sin tarifa", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.assign_rate($1, null, $2::uuid[], '{}')", [hotelId, [categoryId]]),
      ),
    );
    expect(code).toBe("23514");
  });

  it("aislamiento por hotel: no se ven ni se asignan tarifas de otro hotel", async () => {
    const otherRate = (
      await client.query<{ rate_id: string }>(
        "select rate_id from public.room_categories where id = $1",
        [otherCategoryId],
      )
    ).rows[0].rate_id;

    const seen = await asUser(ADMIN, async (c) =>
      (await c.query("select id from public.rates where hotel_id = $1", [otherHotelId])).rowCount,
    );
    expect(seen).toBe(0);

    const wrongRate = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.assign_rate($1, $2, '{}', $3::uuid[])", [
          hotelId,
          otherRate,
          [roomPlain],
        ]),
      ),
    );
    expect(wrongRate).toBe("P0002");

    const wrongRoom = await expectSqlError(() =>
      asUserCommitting(OTHER, (c) =>
        c.query("select public.assign_rate($1, $2, '{}', $3::uuid[])", [
          otherHotelId,
          otherRate,
          [roomPlain],
        ]),
      ),
    );
    expect(wrongRoom).toBe("23514");

    const prices = await expectSqlError(() =>
      asUser(OTHER, (c) => c.query("select * from public.hotel_room_prices($1)", [hotelId])),
    );
    expect(prices).toBe("42501");
    expect((await effective(otherRoom)).night_cents).toBe(9000);
  });

  it("precios para pantallas: panel con origen y web pública con «desde»", async () => {
    const panel = await asUser(RECEP, async (c) =>
      (
        await c.query<{ room_id: string; source: string; rate_name: string }>(
          "select * from public.hotel_room_prices($1)",
          [hotelId],
        )
      ).rows,
    );
    expect(panel.find((r) => r.room_id === roomOwn)?.source).toBe("room");
    expect(panel.find((r) => r.room_id === roomPlain)?.rate_name).toBe("Tarifa Doble");

    const web = await asAnon(async (c) =>
      (
        await c.query<{ category_id: string; night_cents: number; from_night_cents: number }>(
          "select * from public.public_category_prices($1)",
          [hotelId],
        )
      ).rows,
    );
    expect(web).toEqual([
      expect.objectContaining({ category_id: categoryId, night_cents: 12000, from_night_cents: 12000 }),
    ]);
  });
});
