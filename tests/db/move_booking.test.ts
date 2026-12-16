import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let roomAId: string;
let roomBId: string;
let line1Id: string;
let booking1Id: string;

const ADMIN = "70000005-0005-4700-8700-000000000005";
const CAFE = "c2222222-2222-4222-8222-222222222222";
const RECEP = "c3333333-3333-4333-8333-333333333333";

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

async function move(
  userId: string,
  lineId: string,
  roomId: string,
  checkIn: string,
  checkOut: string,
  accept = false,
) {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{
      old_total_cents: number;
      new_total_cents: number;
    }>(
      "select * from public.move_booking_room($1::uuid, $2::uuid, $3::date, $4::date, $5)",
      [lineId, roomId, checkIn, checkOut, accept],
    );
    return r.rows[0];
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "move-admin@demo.local");
  await createUser(CAFE, "move-cafe@demo.local");
  await createUser(RECEP, "move-recep@demo.local");

  hotelId = await createHotel(client, "move-hotel", "Hotel Mover");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, CAFE, "cafeteria");
  await addMember(client, hotelId, RECEP, "reception");

  const categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'standard', 'Estándar', 10000, 0, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;

  roomAId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order)
       values ($1, $2, 'M-101', 1) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  roomBId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order, base_price_cents)
       values ($1, $2, 'M-102', 2, 15000) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;

  const guestId = (
    await client.query<{ id: string }>(
      `insert into public.guests (hotel_id, full_name) values ($1, 'Huésped Mover') returning id`,
      [hotelId],
    )
  ).rows[0].id;

  booking1Id = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents, adults)
       values ($1, 'MOV-0001', $2, '2099-01-10', '2099-01-12', 'confirmed', 20000, 1) returning id`,
      [hotelId, guestId],
    )
  ).rows[0].id;
  line1Id = (
    await client.query<{ id: string }>(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
       values ($1, $2, $3, '2099-01-10', '2099-01-12', 20000, 'confirmed') returning id`,
      [booking1Id, hotelId, roomAId],
    )
  ).rows[0].id;

  // Segunda reserva ocupando la habitación B en las mismas fechas.
  const booking2Id = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents, adults)
       values ($1, 'MOV-0002', $2, '2099-01-10', '2099-01-12', 'confirmed', 30000, 1) returning id`,
      [hotelId, guestId],
    )
  ).rows[0].id;
  await client.query(
    `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
     values ($1, $2, $3, '2099-01-10', '2099-01-12', 30000, 'confirmed')`,
    [booking2Id, hotelId, roomBId],
  );

  // Pago parcial sobre la reserva 1 (para la guarda de cambio de precio).
  await client.query(
    `insert into public.payments (hotel_id, booking_id, amount_cents, method, type, created_by)
     values ($1, $2, 5000, 'cash', 'deposit', $3)`,
    [hotelId, booking1Id, ADMIN],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_charges where hotel_id = $1", [hotelId]);
  // payments es inmutable (sin DELETE) y referencia a bookings: la DB de
  // pruebas es efímera, no se borran bookings/guests/rooms/categories.
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, CAFE, RECEP],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, CAFE, RECEP]]);
  await client.end();
});

describe("move_booking_room (0101)", () => {
  it("mover sobre una habitación ocupada se rechaza", async () => {
    const code = await expectSqlError(() =>
      move(ADMIN, line1Id, roomBId, "2099-01-10", "2099-01-12", true),
    );
    expect(code).toBe("23P01");
  });

  it("con pagos y cambio de precio exige confirmación explícita", async () => {
    // B cuesta 15000 propios: 2 noches = 30000 ≠ 20000 actuales.
    const code = await expectSqlError(() =>
      move(ADMIN, line1Id, roomBId, "2099-01-20", "2099-01-22", false),
    );
    expect(code).toBe("23514");
  });

  it("mover a otra habitación y fecha actualiza precio, total y auditoría", async () => {
    const result = await move(ADMIN, line1Id, roomBId, "2099-01-20", "2099-01-22", true);
    expect(result.old_total_cents).toBe(20000);
    expect(result.new_total_cents).toBe(30000);

    const { rows } = await client.query<{ room_id: string; price_cents: number }>(
      "select room_id, price_cents from public.booking_rooms where id = $1",
      [line1Id],
    );
    expect(rows[0].room_id).toBe(roomBId);
    expect(rows[0].price_cents).toBe(30000);

    const { rows: audit } = await client.query<{ detail: Record<string, unknown> }>(
      "select detail from public.audit_log where hotel_id = $1 and entity = 'booking_room' and entity_id = $2 order by id desc limit 1",
      [hotelId, line1Id],
    );
    expect(audit[0].detail.before).toBeTruthy();
    expect(audit[0].detail.after).toBeTruthy();
  });

  it("Recepción (bookings.edit) puede mover (0116)", async () => {
    const result = await move(RECEP, line1Id, roomBId, "2099-01-20", "2099-01-22", true);
    expect(result.new_total_cents).toBe(30000);
  });

  it("sin permiso de modificar reservas no se puede mover", async () => {
    const code = await expectSqlError(() =>
      move(CAFE, line1Id, roomAId, "2099-02-01", "2099-02-02", true),
    );
    expect(code).toBe("42501");
  });

  it("extender la estadía recalcula el precio por noches", async () => {
    const result = await move(ADMIN, line1Id, roomBId, "2099-01-20", "2099-01-23", true);
    expect(result.new_total_cents).toBe(45000); // 15000 × 3
  });
});
