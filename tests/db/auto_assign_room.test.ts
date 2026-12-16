import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Asignación automática en el panel (M8): la base aporta las dos garantías
 * que usa el resolver del servidor — cotización por habitación (la más
 * barata manda, a igual precio el orden manual) y la restricción de
 * exclusión que corta la carrera entre dos altas simultáneas. La elección
 * en sí se prueba en tests/unit/room-availability.test.ts.
 */

let client: Client;
let hotelId: string;
let categoryId: string;
let roomA: string; // precio propio caro
let roomB: string; // precio propio empatado, segundo en el orden
let roomC: string; // precio propio empatado, primero en el orden

const ADMIN = "70000030-0030-4700-8700-000000000030";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "autoassign-admin@demo.local");
  hotelId = await createHotel(client, "autoassign-hotel", "Hotel Asignación");
  await client.query("update public.hotels set weekend_nights = '{}' where id = $1", [hotelId]);
  await addMember(client, hotelId, ADMIN, "hotel_admin");

  categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 50000, 0, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  const ownRoom = async (code: string, sort: number, price: number) =>
    (
      await client.query<{ id: string }>(
        `insert into public.rooms (hotel_id, category_id, code, sort_order, base_price_cents, extra_guest_cents)
         values ($1, $2, $3, $4, $5, 0) returning id`,
        [hotelId, categoryId, code, sort, price],
      )
    ).rows[0].id;
  roomA = await ownRoom("A-1", 3, 90000);
  roomB = await ownRoom("B-1", 2, 20000);
  roomC = await ownRoom("C-1", 1, 20000);
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.bookings where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_blocks where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_categories where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rates where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = $1", [ADMIN]);
  await client.query("delete from auth.users where id = $1", [ADMIN]);
  await client.end();
});

describe("asignación automática: primitivas en la base (M8)", () => {
  it("la cotización por habitación respeta el precio propio y empata en el orden manual", async () => {
    const { rows } = await asUser(ADMIN, async (c) =>
      c.query<{ room_id: string; total_cents: number }>(
        `select room_id, total_cents from public.panel_booking_quote($1, $2::uuid[], '2099-01-05'::date, '2099-01-06'::date, 1)`,
        [hotelId, [roomA, roomB, roomC]],
      ),
    );
    const byRoom = new Map(rows.map((r) => [r.room_id, r.total_cents]));
    expect(byRoom.get(roomA)).toBe(90000);
    expect(byRoom.get(roomB)).toBe(20000);
    expect(byRoom.get(roomC)).toBe(20000);
  });

  it("sin libres: ocupadas y bloqueadas quedan fuera del conjunto elegible", async () => {
    const bookingId = (
      await client.query<{ id: string }>(
        `insert into public.bookings (hotel_id, code, check_in, check_out, status)
         values ($1, 'AUTO-OCUPADA', '2099-01-05', '2099-01-06', 'confirmed') returning id`,
        [hotelId],
      )
    ).rows[0].id;
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
       values ($1, $2, $3, '2099-01-05', '2099-01-06', 'confirmed')`,
      [bookingId, hotelId, roomC],
    );
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
       values ($1, $2, $3, '2099-01-05', '2099-01-06', 'confirmed')`,
      [bookingId, hotelId, roomB],
    );
    await client.query(
      `insert into public.room_blocks (hotel_id, room_id, check_in, check_out, reason)
       values ($1, $2, '2099-01-05', '2099-01-06', 'QA bloqueo auto')`,
      [hotelId, roomA],
    );

    const { rows } = await client.query<{ n: number }>(
      `select count(*)::int as n from public.rooms r
       where r.hotel_id = $1 and r.category_id = $2 and r.status = 'active'
         and not exists (select 1 from public.booking_rooms br
                         where br.room_id = r.id and br.status in ('pending', 'confirmed')
                           and br.check_in < '2099-01-06'::date and br.check_out > '2099-01-05'::date)
         and not exists (select 1 from public.room_blocks rb
                         where rb.hotel_id = $1 and (rb.room_id = r.id or rb.room_id is null)
                           and rb.check_in < '2099-01-06'::date and rb.check_out > '2099-01-05'::date)`,
      [hotelId, categoryId],
    );
    expect(rows[0].n).toBe(0);
  });

  it("carrera: dos inserciones solapadas en la misma habitación, solo una gana", async () => {
    const heads: string[] = [];
    for (const code of ["AUTO-C1", "AUTO-C2"]) {
      const { rows } = await client.query<{ id: string }>(
        `insert into public.bookings (hotel_id, code, check_in, check_out, status)
         values ($1, $2, '2099-02-01', '2099-02-03', 'confirmed') returning id`,
        [hotelId, code],
      );
      heads.push(rows[0].id);
    }
    const c1 = await superuserClient();
    const c2 = await superuserClient();
    try {
      const results = await Promise.allSettled([
        c1.query(
          `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
           values ($1, $2, $3, '2099-02-01', '2099-02-03', 'confirmed')`,
          [heads[0], hotelId, roomC],
        ),
        c2.query(
          `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
           values ($1, $2, $3, '2099-02-02', '2099-02-04', 'confirmed')`,
          [heads[1], hotelId, roomC],
        ),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const failed = results.filter((r) => r.status === "rejected");
      expect(failed).toHaveLength(1);
      expect(["23P01", "40P01"]).toContain((failed[0] as PromiseRejectedResult).reason?.code);
    } finally {
      await c1.end();
      await c2.end();
    }
  });
});
