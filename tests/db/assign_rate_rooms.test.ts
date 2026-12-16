import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Elegir tarifa desde Habitaciones (0121, D-203): alcanza con rooms.edit +
 * rates.view; queda auditado con la tarifa anterior y la nueva; las reservas
 * hechas conservan su precio.
 */

let client: Client;
let hotelId: string;
let categoryId: string;
let categoryRateId: string;
let groupRateId: string;
let roomId: string;

const ROOMS_EDITOR = "70000004-0004-4700-8700-000000000004"; // rooms.edit + rates.view
const ROOMS_ONLY = "c2222222-2222-4222-8222-222222222222"; // rooms.edit sin rates.view
const VIEWER = "c3333333-3333-4333-8333-333333333333"; // rates.view sin rooms.edit

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [id],
  );
}

async function createRole(code: string, perms: Array<[string, string]>) {
  await client.query(
    `insert into public.roles (hotel_id, code, name) values ($1, $2, $2)`,
    [hotelId, code],
  );
  for (const [module, action] of perms) {
    await client.query(
      `insert into public.role_permissions (role_id, permission_id)
       select r.id, p.id from public.roles r, public.permissions p
       where r.hotel_id = $1 and r.code = $2 and p.module = $3 and p.action = $4`,
      [hotelId, code, module, action],
    );
  }
}

async function assign(userId: string, rateId: string | null, rooms: string[], categories: string[] = []) {
  return asUserCommitting(userId, (c) =>
    c.query("select public.assign_rate($1, $2, $3::uuid[], $4::uuid[])", [hotelId, rateId, categories, rooms]),
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ROOMS_EDITOR, "rooms-editor@demo.local");
  await createUser(ROOMS_ONLY, "rooms-only@demo.local");
  await createUser(VIEWER, "rates-viewer@demo.local");
  hotelId = await createHotel(client, "asignar-tarifa", "Hotel Asignar Tarifa");
  await createRole("editor_hab", [["rooms", "view"], ["rooms", "edit"], ["rates", "view"]]);
  await createRole("solo_hab", [["rooms", "view"], ["rooms", "edit"]]);
  await createRole("ve_tarifas", [["rooms", "view"], ["rates", "view"]]);
  await addMember(client, hotelId, ROOMS_EDITOR, "editor_hab");
  await addMember(client, hotelId, ROOMS_ONLY, "solo_hab");
  await addMember(client, hotelId, VIEWER, "ve_tarifas");

  const cat = await client.query<{ id: string; rate_id: string }>(
    `insert into public.room_categories (hotel_id, code, name, base_price_cents, max_occupancy)
     values ($1, 'doble', 'Doble', 1300000, 2) returning id, rate_id`,
    [hotelId],
  );
  categoryId = cat.rows[0].id;
  // La tarifa automática la crea un disparador después del insert.
  categoryRateId = (
    await client.query<{ rate_id: string }>("select rate_id from public.room_categories where id = $1", [categoryId])
  ).rows[0].rate_id;
  groupRateId = (
    await client.query<{ id: string }>(
      `insert into public.rates (hotel_id, name, night_cents, extra_guest_cents, currency)
       values ($1, 'Vista al mar', 1800000, 0, 'ARS') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  roomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'A-1') returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  const users = [ROOMS_EDITOR, ROOMS_ONLY, VIEWER];
  await client.query("delete from public.profiles where id = any($1::uuid[])", [users]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [users]);
  await client.end();
});

async function priceOf(id: string) {
  const { rows } = await client.query("select night_cents, source from public.room_effective_price($1)", [id]);
  return rows[0];
}

describe("elegir tarifa desde Habitaciones (0121)", () => {
  it("con editar habitaciones + ver tarifas: asigna, cobra la nueva y audita anterior y nueva", async () => {
    expect(await priceOf(roomId)).toEqual({ night_cents: 1300000, source: "category_rate" });
    await assign(ROOMS_EDITOR, groupRateId, [roomId]);
    expect(await priceOf(roomId)).toEqual({ night_cents: 1800000, source: "room_rate" });

    const { rows } = await client.query(
      `select actor_user_id, detail from public.audit_log
       where hotel_id = $1 and entity = 'rate' and action = 'assign' order by id desc limit 1`,
      [hotelId],
    );
    expect(rows[0].actor_user_id).toBe(ROOMS_EDITOR);
    expect(rows[0].detail).toMatchObject({
      rate_id: groupRateId,
      rate_name: "Vista al mar",
      rooms: [{ id: roomId, previous_rate_id: null, previous_rate_name: null }],
    });

    // Volver a la de la categoría.
    await assign(ROOMS_EDITOR, null, [roomId]);
    expect(await priceOf(roomId)).toEqual({ night_cents: 1300000, source: "category_rate" });
    const last = await client.query(
      `select detail from public.audit_log where hotel_id = $1 and entity = 'rate' order by id desc limit 1`,
      [hotelId],
    );
    expect(last.rows[0].detail.rooms[0]).toMatchObject({ previous_rate_name: "Vista al mar" });
  });

  it("la categoría también: elige otra tarifa y no puede quedar sin tarifa", async () => {
    await assign(ROOMS_EDITOR, groupRateId, [], [categoryId]);
    expect(await priceOf(roomId)).toEqual({ night_cents: 1800000, source: "category_rate" });
    expect(await expectSqlError(() => assign(ROOMS_EDITOR, null, [], [categoryId]))).toBe("23514");
    await assign(ROOMS_EDITOR, categoryRateId, [], [categoryId]);
  });

  it("las reservas hechas conservan su precio", async () => {
    const booking = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out, status, origin)
       values ($1, 'QA-ASIG-1', '2099-01-01', '2099-01-03', 'confirmed', 'phone') returning id`,
      [hotelId],
    );
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
       values ($1, $2, $3, '2099-01-01', '2099-01-03', 2600000, 'confirmed')`,
      [booking.rows[0].id, hotelId, roomId],
    );
    await assign(ROOMS_EDITOR, groupRateId, [roomId]);
    const { rows } = await client.query("select price_cents from public.booking_rooms where booking_id = $1", [
      booking.rows[0].id,
    ]);
    expect(rows[0].price_cents).toBe(2600000);
    await assign(ROOMS_EDITOR, null, [roomId]);
  });

  it("sin ver tarifas, o sin editar habitaciones, no puede; y no crea ni edita tarifas", async () => {
    expect(await expectSqlError(() => assign(ROOMS_ONLY, groupRateId, [roomId]))).toBe("42501");
    expect(await expectSqlError(() => assign(VIEWER, groupRateId, [roomId]))).toBe("42501");
    expect(
      await expectSqlError(() =>
        asUserCommitting(ROOMS_EDITOR, (c) =>
          c.query("select public.update_rate($1, 'Cambio', 1, 0)", [groupRateId]),
        ),
      ),
    ).toBe("42501");
  });
});
