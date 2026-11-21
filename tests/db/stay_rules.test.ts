import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let otherHotel: string;
let category: string;
let otherCategory: string;

const USER_ADMIN = "11111111-5555-4555-8555-111111111111";
const USER_RECEPTION = "22222222-5555-4555-8555-222222222222";

beforeAll(async () => {
  client = await superuserClient();

  for (const [id, email] of [
    [USER_ADMIN, "stayadmin@demo.local"],
    [USER_RECEPTION, "stayrec@demo.local"],
  ] as const) {
    await client.query(
      `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
      [id, email],
    );
    await client.query(
      `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario Stay', false) on conflict (id) do nothing`,
      [id],
    );
  }

  hotel = await createHotel(client, "stay-rules-h", "Hotel Stay");
  otherHotel = await createHotel(client, "stay-rules-o", "Hotel Other");
  await addMember(client, hotel, USER_ADMIN, "hotel_admin");
  await addMember(client, hotel, USER_RECEPTION, "reception");

  category = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code) values ($1, 'Doble', 'doble') returning id`,
      [hotel],
    )
  ).rows[0].id;

  otherCategory = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code) values ($1, 'Otra', 'otra') returning id`,
      [otherHotel],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.room_categories where hotel_id = any($1::uuid[])", [
    [hotel, otherHotel],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotel, otherHotel],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotel, otherHotel],
  ]);
  for (const id of [USER_ADMIN, USER_RECEPTION]) {
    await client.query("delete from public.profiles where id = $1", [id]);
    await client.query("delete from auth.users where id = $1", [id]);
  }
  await client.end();
});

describe("configuración de reglas de estadía", () => {
  it("el admin configura las reglas del hotel", async () => {
    await asUserCommitting(USER_ADMIN, (c) =>
      c.query(
        `select public.set_hotel_stay_rules($1::uuid, 2, 7, ARRAY[1,2,3,4,5]::smallint[], ARRAY[1,2,3,4,5]::smallint[])`,
        [hotel],
      ),
    );

    const { rows } = await client.query<{
      settings: { min_stay: number; max_stay: number; checkin_days: number[] };
    }>(`select settings from public.hotels where id = $1`, [hotel]);
    expect(rows[0].settings.min_stay).toBe(2);
    expect(rows[0].settings.max_stay).toBe(7);
    expect(rows[0].settings.checkin_days).toEqual([1, 2, 3, 4, 5]);
  });

  it("la recepción no puede configurar las reglas", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(USER_RECEPTION, (c) =>
        c.query(`select public.set_hotel_stay_rules($1::uuid, 3, null, null, null)`, [hotel]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("el admin configura las reglas de una categoría", async () => {
    await asUserCommitting(USER_ADMIN, (c) =>
      c.query(
        `select public.set_category_stay_rules($1::uuid, $2::uuid, 4, null, null, null)`,
        [hotel, category],
      ),
    );

    const { rows } = await client.query<{ min_stay: number | null; max_stay: number | null }>(
      `select min_stay, max_stay from public.room_categories where id = $1`,
      [category],
    );
    expect(rows[0].min_stay).toBe(4);
    expect(rows[0].max_stay).toBeNull();
  });

  it("no puede configurar una categoría de otro hotel", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(USER_ADMIN, (c) =>
        c.query(
          `select public.set_category_stay_rules($1::uuid, $2::uuid, 1, null, null, null)`,
          [hotel, otherCategory],
        ),
      ),
    );
    expect(code).toBe("23514");
  });
});
