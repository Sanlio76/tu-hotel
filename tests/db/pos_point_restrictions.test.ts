import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let hotelBId: string;
let pointAId: string;
let pointBId: string;
let productAId: string;
let productBId: string;
let cafeMembershipId: string;
let adminMembershipId: string;

const PLATFORM = "e1111111-1111-4111-8111-111111111111";
const ADMIN = "e2222222-2222-4222-8222-222222222222";
const CAFE = "e3333333-3333-4333-8333-333333333333";
const RECEP = "e4444444-4444-4444-8444-444444444444";

async function createUser(id: string, email: string, platformAdmin = false) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', $2)
     on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
    [id, platformAdmin],
  );
}

async function sell(userId: string, pointId: string, productId: string) {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ create_pos_sale: string }>(
      "select public.create_pos_sale($1::uuid, $2::uuid, $3::jsonb, 'paid', 'cash', null::uuid, null, false, null) as create_pos_sale",
      [
        hotelId,
        pointId,
        JSON.stringify([{ product_id: productId, quantity: 1 }]),
      ],
    );
    return r.rows[0].create_pos_sale;
  });
}

async function setPoints(
  userId: string,
  membershipId: string,
  restricted: boolean,
  pointIds: string[],
) {
  return asUserCommitting(userId, (c) =>
    c.query("select public.set_membership_pos_points($1::uuid, $2, $3::uuid[])", [
      membershipId,
      restricted,
      pointIds,
    ]),
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "pos-restrict-platform@demo.local", true);
  await createUser(ADMIN, "pos-restrict-admin@demo.local");
  await createUser(CAFE, "pos-restrict-cafe@demo.local");
  await createUser(RECEP, "pos-restrict-recep@demo.local");

  hotelId = await createHotel(client, "pos-restrict-hotel", "Hotel Restringido");
  hotelBId = await createHotel(client, "pos-restrict-hotel-b", "Hotel B Restringido");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, CAFE, "cafeteria");
  await addMember(client, hotelId, RECEP, "reception");

  const { rows: ms } = await client.query<{ id: string; user_id: string }>(
    "select id, user_id from public.memberships where hotel_id = $1 and user_id in ($2, $3)",
    [hotelId, CAFE, ADMIN],
  );
  cafeMembershipId = ms.find((m) => m.user_id === CAFE)!.id;
  adminMembershipId = ms.find((m) => m.user_id === ADMIN)!.id;

  pointAId = (
    await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Cafetería') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  const otherHotelPointId = (
    await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Ajena') returning id`,
      [hotelBId],
    )
  ).rows[0].id;
  void otherHotelPointId;
  pointBId = (
    await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Bar') returning id`,
      [hotelId],
    )
  ).rows[0].id;

  productAId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents)
       values ($1, $2, 'Café', 'Cafe restringido', 10000) returning id`,
      [hotelId, pointAId],
    )
  ).rows[0].id;
  productBId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents)
       values ($1, $2, 'Bar', 'Trago restringido', 20000) returning id`,
      [hotelId, pointBId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.pos_sale_items where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query("delete from public.pos_sales where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query("delete from public.pos_products where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query("delete from public.pos_points where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  for (const hid of [hotelId, hotelBId]) {
    await client.query("delete from public.memberships where hotel_id = $1", [hid]);
    await client.query("delete from public.roles where hotel_id = $1", [hid]);
  }
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [PLATFORM, ADMIN, CAFE, RECEP],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [PLATFORM, ADMIN, CAFE, RECEP],
  ]);
  await client.end();
});

describe("puntos de venta por usuario (0089)", () => {
  it("sin restricción, la cafetería vende en cualquier punto", async () => {
    const saleId = await sell(CAFE, pointBId, productBId);
    expect(saleId).toBeTruthy();
  });

  it("restringido a Cafetería: en Bar la venta se rechaza; en Cafetería pasa", async () => {
    await setPoints(PLATFORM, cafeMembershipId, true, [pointAId]);

    const code = await expectSqlError(() => sell(CAFE, pointBId, productBId));
    expect(code).toBe("42501");

    const saleId = await sell(CAFE, pointAId, productAId);
    expect(saleId).toBeTruthy();
  });

  it("el contexto de sesión trae la restricción y los puntos asignados", async () => {
    const ctx = await asUser(CAFE, async (c) => {
      const r = await c.query<{ get_session_context: Record<string, unknown> }>(
        "select public.get_session_context() as get_session_context",
      );
      return r.rows[0].get_session_context;
    });
    const hotels = ctx.hotels as Array<Record<string, unknown>>;
    expect(hotels[0].pos_restricted).toBe(true);
    expect(hotels[0].pos_point_ids).toEqual([pointAId]);
  });

  it("volver a «todos» restaura la venta en cualquier punto", async () => {
    await setPoints(PLATFORM, cafeMembershipId, false, []);
    const saleId = await sell(CAFE, pointBId, productBId);
    expect(saleId).toBeTruthy();
  });

  it("el Administrador del hotel vende en todos aunque esté restringido", async () => {
    await setPoints(PLATFORM, adminMembershipId, true, [pointAId]);
    const saleId = await sell(ADMIN, pointBId, productBId);
    expect(saleId).toBeTruthy();
  });

  it("sin staff.manage no se pueden asignar puntos; un punto de otro hotel se rechaza", async () => {
    const code = await expectSqlError(() =>
      setPoints(RECEP, cafeMembershipId, true, [pointAId]),
    );
    expect(code).toBe("42501");

    const { rows } = await client.query<{ id: string }>(
      "select id from public.pos_points where hotel_id = $1 limit 1",
      [hotelBId],
    );
    const code2 = await expectSqlError(() =>
      setPoints(PLATFORM, cafeMembershipId, true, [rows[0].id]),
    );
    expect(code2).toBe("23514");
  });
});
