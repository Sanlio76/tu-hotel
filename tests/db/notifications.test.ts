import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;

const USER_ADMIN_A = "11111111-7777-4777-8777-111111111111";
const USER_ADMIN_B = "22222222-6666-4666-8666-222222222222";

beforeAll(async () => {
  client = await superuserClient();

  for (const [id, email] of [
    [USER_ADMIN_A, "notif-a@demo.local"],
    [USER_ADMIN_B, "notif-b@demo.local"],
  ] as const) {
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

  hotelA = await createHotel(client, "notif-a", "Hotel Notif A");
  hotelB = await createHotel(client, "notif-b", "Hotel Notif B");
  await addMember(client, hotelA, USER_ADMIN_A, "hotel_admin");
  await addMember(client, hotelB, USER_ADMIN_B, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.notifications where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_ADMIN_B],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_ADMIN_B],
  ]);
  await client.end();
});

describe("notificaciones simuladas", () => {
  it("una solicitud web genera una notificación", async () => {
    await client.query(
      `insert into public.bookings (hotel_id, code, check_in, check_out, origin, status)
       values ($1, 'W-1', '2027-09-01', '2027-09-02', 'web', 'pending')`,
      [hotelA],
    );

    const r = await client.query<{ count: string }>(
      "select count(*) from public.notifications where hotel_id = $1",
      [hotelA],
    );
    expect(Number(r.rows[0].count)).toBe(1);
  });

  it("una reserva manual (no web) no genera notificación", async () => {
    await client.query(
      `insert into public.bookings (hotel_id, code, check_in, check_out, origin, status)
       values ($1, 'M-1', '2027-09-05', '2027-09-06', 'phone', 'confirmed')`,
      [hotelA],
    );

    const r = await client.query<{ count: string }>(
      "select count(*) from public.notifications where hotel_id = $1",
      [hotelA],
    );
    // Sigue siendo 1 (la del test anterior), no se sumó una nueva.
    expect(Number(r.rows[0].count)).toBe(1);
  });

  it("un usuario solo ve las notificaciones de su hotel", async () => {
    await client.query(
      `insert into public.bookings (hotel_id, code, check_in, check_out, origin, status)
       values ($1, 'W-B', '2027-09-01', '2027-09-02', 'web', 'pending')`,
      [hotelB],
    );

    const count = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*) from public.notifications where hotel_id = $1",
        [hotelB],
      );
      return Number(r.rows[0].count);
    });
    expect(count).toBe(0);
  });

  it("anon no puede leer notificaciones", async () => {
    const code = await expectSqlError(() =>
      asAnon((c) => c.query("select count(*) from public.notifications")),
    );
    expect(code).toBe("42501");
  });
});
