import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let room: string;
let roomB: string;

const USER_HOUSE = "11111111-dddd-4ddd-8ddd-aaaaaaaaaaaa";
const USER_RECEP = "22222222-eeee-4eee-8eee-aaaaaaaaaaaa";
const USER_HOUSE_B = "33333333-ffff-4fff-8fff-aaaaaaaaaaaa";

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

beforeAll(async () => {
  client = await superuserClient();

  await createUser(USER_HOUSE, "house@demo.local");
  await createUser(USER_RECEP, "house-rec@demo.local");
  await createUser(USER_HOUSE_B, "house-b@demo.local");

  hotelA = await createHotel(client, "house-a", "Hotel Limpieza");
  hotelB = await createHotel(client, "house-b", "Hotel Limpieza B");
  await addMember(client, hotelA, USER_HOUSE, "housekeeping");
  await addMember(client, hotelA, USER_RECEP, "reception");
  await addMember(client, hotelB, USER_HOUSE_B, "housekeeping");

  room = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '101') returning id`,
      [hotelA],
    )
  ).rows[0].id;
  roomB = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '201') returning id`,
      [hotelB],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [USER_HOUSE, USER_RECEP, USER_HOUSE_B],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [USER_HOUSE, USER_RECEP, USER_HOUSE_B],
  ]);
  await client.end();
});

describe("limpieza", () => {
  it("housekeeping marca una habitación como sucia", async () => {
    const status = await asUser(USER_HOUSE, async (c) => {
      await c.query("select public.set_room_clean_status($1::uuid, 'dirty')", [room]);
      const r = await c.query<{ clean_status: string }>(
        "select clean_status from public.rooms where id = $1",
        [room],
      );
      return r.rows[0].clean_status;
    });
    expect(status).toBe("dirty");
  });

  it("recepción no puede cambiar el estado de limpieza", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_RECEP, (c) =>
        c.query("select public.set_room_clean_status($1::uuid, 'clean')", [room]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("room_occupancy devuelve occupied con una reserva en curso", async () => {
    const booking = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out, status)
       values ($1, 'H-1', current_date - 1, current_date + 1, 'checked_in') returning id`,
      [hotelA],
    );
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
       values ($1, $2, $3, current_date - 1, current_date + 1, 'confirmed')`,
      [booking.rows[0].id, hotelA, room],
    );

    const occupancy = await asUser(USER_HOUSE, async (c) => {
      const r = await c.query<{ room_occupancy: string }>(
        "select public.room_occupancy($1::uuid)",
        [room],
      );
      return r.rows[0].room_occupancy;
    });
    expect(occupancy).toBe("occupied");
  });

  it("room_occupancy rechaza una habitación de otro hotel", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_HOUSE, (c) =>
        c.query("select public.room_occupancy($1::uuid)", [roomB]),
      ),
    );
    expect(code).toBe("42501");
  });
});
