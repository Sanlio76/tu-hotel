import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let roomId: string;
let bookingId: string;
let guestId: string;

const HOUSEKEEPING = "99999999-aaaa-4999-8999-999999999999";
const OUTSIDER = "99999999-bbbb-4999-8999-999999999999";

type Occupancy = {
  room_id: string;
  check_in: string;
  check_out: string;
  status: string;
};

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
  await createUser(HOUSEKEEPING, "occupancy-housekeeping@demo.local");
  await createUser(OUTSIDER, "occupancy-outsider@demo.local");

  hotelId = await createHotel(client, "occupancy-hotel", "Hotel Ocupación");
  await addMember(client, hotelId, HOUSEKEEPING, "housekeeping");

  roomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, 'OCC-1') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  guestId = (
    await client.query<{ id: string }>(
      `insert into public.guests (hotel_id, full_name) values ($1, 'Huésped Secreto') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  bookingId = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       values ($1, 'OCC-001', $2, '2027-03-10', '2027-03-13', 'confirmed', 100000) returning id`,
      [hotelId, guestId],
    )
  ).rows[0].id;
  await client.query(
    `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
     values ($1, $2, $3, '2027-03-10', '2027-03-13', 100000, 'confirmed')`,
    [bookingId, hotelId, roomId],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.guests where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [HOUSEKEEPING, OUTSIDER],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [HOUSEKEEPING, OUTSIDER],
  ]);
  await client.end();
});

describe("room_occupancy (0057)", () => {
  it("rooms.view sin bookings.view ve la ocupación sin datos del huésped", async () => {
    const rows = await asUser(HOUSEKEEPING, async (c) => {
      const r = await c.query<Occupancy>(
        "select * from public.room_occupancy($1::uuid, '2027-03-01'::date, '2027-04-01'::date)",
        [hotelId],
      );
      return r.rows;
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].room_id).toBe(roomId);
    expect(rows[0].status).toBe("confirmed");
    // Sin columnas de huésped ni código: solo ocupación.
    expect(Object.keys(rows[0]).sort()).toEqual([
      "check_in",
      "check_out",
      "room_id",
      "status",
    ]);
  });

  it("por RLS no puede leer booking_rooms ni bookings directamente", async () => {
    const counts = await asUser(HOUSEKEEPING, async (c) => {
      const a = await c.query<{ count: string }>(
        "select count(*)::text as count from public.booking_rooms where hotel_id = $1",
        [hotelId],
      );
      const b = await c.query<{ count: string }>(
        "select count(*)::text as count from public.bookings where hotel_id = $1",
        [hotelId],
      );
      return [Number(a.rows[0].count), Number(b.rows[0].count)];
    });
    expect(counts).toEqual([0, 0]);
  });

  it("un no miembro recibe permiso insuficiente", async () => {
    const code = await expectSqlError(() =>
      asUser(OUTSIDER, (c) =>
        c.query(
          "select * from public.room_occupancy($1::uuid, '2027-03-01'::date, '2027-04-01'::date)",
          [hotelId],
        ),
      ),
    );
    expect(code).toBe("42501");
  });

  it("fuera del rango no devuelve la reserva", async () => {
    const rows = await asUser(HOUSEKEEPING, async (c) => {
      const r = await c.query<Occupancy>(
        "select * from public.room_occupancy($1::uuid, '2027-04-01'::date, '2027-05-01'::date)",
        [hotelId],
      );
      return r.rows;
    });
    expect(rows).toHaveLength(0);
  });
});
