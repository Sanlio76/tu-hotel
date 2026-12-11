import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let roomId: string;

const HOUSEKEEPING = "cccccccc-cccc-4ccc-8ccc-999999999999";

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
  await createUser(HOUSEKEEPING, "today-housekeeping@demo.local");
  hotelId = await createHotel(client, "today-hotel", "Hotel Hoy");
  await client.query("update public.hotels set timezone = 'America/Argentina/Buenos_Aires', published = true where id = $1", [
    hotelId,
  ]);
  await addMember(client, hotelId, HOUSEKEEPING, "housekeeping");
  roomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, 'HOY-1') returning id`,
      [hotelId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_blocks where hotel_id = $1", [hotelId]);
  await client.query("delete from public.guests where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where id = $1", [roomId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = $1", [HOUSEKEEPING]);
  await client.query("delete from auth.users where id = $1", [HOUSEKEEPING]);
  await client.end();
});

describe("hoy según timezone del hotel (0059)", () => {
  it("room_occupancy por rango rechaza más de 400 días y acepta 400", async () => {
    const tooLong = await expectSqlError(() =>
      asUser(HOUSEKEEPING, (c) =>
        c.query(
          "select * from public.room_occupancy($1::uuid, '2027-01-01'::date, '2028-03-01'::date)",
          [hotelId],
        ),
      ),
    );
    expect(tooLong).toBe("23514");

    const rows = await asUser(HOUSEKEEPING, async (c) => {
      const r = await c.query(
        "select * from public.room_occupancy($1::uuid, '2027-01-01'::date, '2028-02-05'::date)",
        [hotelId],
      );
      return r.rows;
    });
    expect(Array.isArray(rows)).toBe(true);
  });

  it("room_occupancy de habitación usa el hoy del hotel para checked_in", async () => {
    const guestId = (
      await client.query<{ id: string }>(
        `insert into public.guests (hotel_id, full_name) values ($1, 'Huésped Hoy') returning id`,
        [hotelId],
      )
    ).rows[0].id;
    await client.query(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       select $1, 'HOY-1', $2,
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date - 1),
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date + 1),
              'checked_in', 1000`,
      [hotelId, guestId],
    );
    const bookingId = (
      await client.query<{ id: string }>(
        "select id from public.bookings where hotel_id = $1 and code = 'HOY-1'",
        [hotelId],
      )
    ).rows[0].id;
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
       select $1, $2, $3,
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date - 1),
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date + 1),
              1000, 'confirmed'`,
      [bookingId, hotelId, roomId],
    );

    const occ = await asUser(HOUSEKEEPING, async (c) => {
      const r = await c.query<{ room_occupancy: string }>(
        "select public.room_occupancy($1::uuid) as room_occupancy",
        [roomId],
      );
      return r.rows[0].room_occupancy;
    });
    expect(occ).toBe("occupied");
  });

  it("hotel_blocks solo incluye bloqueos vigentes en la zona del hotel", async () => {
    await client.query(
      `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
       select $1, $2, 'Futuro',
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date + 1),
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date + 3)`,
      [hotelId, roomId],
    );
    await client.query(
      `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
       select $1, $2, 'Pasado',
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date - 3),
              ((now() at time zone 'America/Argentina/Buenos_Aires')::date - 1)`,
      [hotelId, roomId],
    );

    const reasons = await asAnon(async (c) => {
      const r = await c.query<{ reason: string }>(
        "select reason from public.hotel_blocks($1::uuid)",
        [hotelId],
      );
      return r.rows.map((x) => x.reason);
    });
    expect(reasons).toContain("Futuro");
    expect(reasons).not.toContain("Pasado");
  });
});
