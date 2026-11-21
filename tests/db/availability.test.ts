import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, expectSqlError, superuserClient } from "./helpers";

let client: Client;
let hotelPub: string;
let hotelPriv: string;
let room101: string;
let room102: string;
let catDoble: string;
let catSuite: string;

beforeAll(async () => {
  client = await superuserClient();

  hotelPub = (
    await client.query(
      `insert into public.hotels (slug, name, status, published)
       values ('avail-pub', 'Público', 'active', true) returning id`,
    )
  ).rows[0].id;
  hotelPriv = (
    await client.query(
      `insert into public.hotels (slug, name, status, published)
       values ('avail-priv', 'Privado', 'active', false) returning id`,
    )
  ).rows[0].id;

  catDoble = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code) values ($1, 'Doble', 'doble') returning id`,
      [hotelPub],
    )
  ).rows[0].id;
  catSuite = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code) values ($1, 'Suite', 'suite') returning id`,
      [hotelPub],
    )
  ).rows[0].id;

  room101 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '101') returning id`,
      [hotelPub, catDoble],
    )
  ).rows[0].id;
  room102 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '102') returning id`,
      [hotelPub, catDoble],
    )
  ).rows[0].id;
  await client.query(
    `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '103')`,
    [hotelPub, catDoble],
  );
  await client.query(
    `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '301')`,
    [hotelPub, catSuite],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.room_blocks where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.room_categories where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.hotels where id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.end();
});

type Row = {
  category_name: string;
  total_rooms: number;
  booked_rooms: number;
  blocked_rooms: number;
  available_rooms: number;
};

async function availability(checkIn: string, checkOut: string): Promise<Row[]> {
  return asAnon(async (c) => {
    const r = await c.query<Row>(
      `select category_name, total_rooms, booked_rooms, blocked_rooms, available_rooms
       from public.category_availability($1::uuid, $2::date, $3::date)
       order by category_name`,
      [hotelPub, checkIn, checkOut],
    );
    return r.rows;
  });
}

describe("disponibilidad por categoría (anónimo)", () => {
  it("sin reservas ni bloqueos, todo está libre", async () => {
    const rows = await availability("2027-09-01", "2027-09-02");
    const doble = rows.find((r) => r.category_name === "Doble")!;
    const suiteRow = rows.find((r) => r.category_name === "Suite")!;

    expect(doble.total_rooms).toBe(3);
    expect(doble.available_rooms).toBe(3);
    expect(suiteRow.total_rooms).toBe(1);
    expect(suiteRow.available_rooms).toBe(1);
  });

  it("una reserva reduce la disponibilidad", async () => {
    const booking = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out)
       values ($1, 'B-1', '2027-09-01', '2027-09-03') returning id`,
      [hotelPub],
    );
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
       values ($1, $2, $3, '2027-09-01', '2027-09-03', 'confirmed')`,
      [booking.rows[0].id, hotelPub, room101],
    );

    const rows = await availability("2027-09-01", "2027-09-02");
    const doble = rows.find((r) => r.category_name === "Doble")!;
    expect(doble.booked_rooms).toBe(1);
    expect(doble.available_rooms).toBe(2);
  });

  it("un bloqueo reduce la disponibilidad", async () => {
    await client.query(
      `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
       values ($1, $2, 'Mantenimiento', '2027-09-05', '2027-09-06')`,
      [hotelPub, room102],
    );

    const rows = await availability("2027-09-05", "2027-09-06");
    const doble = rows.find((r) => r.category_name === "Doble")!;
    expect(doble.blocked_rooms).toBe(1);
    expect(doble.available_rooms).toBe(2);
  });

  it("un bloqueo de todo el hotel deja todo ocupado", async () => {
    await client.query(
      `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
       values ($1, null, 'Cierre', '2027-09-10', '2027-09-11')`,
      [hotelPub],
    );

    const rows = await availability("2027-09-10", "2027-09-11");
    const doble = rows.find((r) => r.category_name === "Doble")!;
    expect(doble.available_rooms).toBe(0);
    expect(doble.blocked_rooms).toBe(3);
  });

  it("anon no puede consultar un hotel no publicado", async () => {
    const code = await expectSqlError(() =>
      asAnon((c) =>
        c.query(
          `select * from public.category_availability($1::uuid, '2027-09-01', '2027-09-02')`,
          [hotelPriv],
        ),
      ),
    );
    expect(code).toBe("42501");
  });
});
