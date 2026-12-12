import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asServiceCommitting,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let roomPlainId: string;
let roomPremiumId: string;

const ADMIN = "f1111111-1111-4111-8111-111111111111";
const CAFE = "f2222222-2222-4222-8222-222222222222";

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

async function roomPrice(bookingId: string): Promise<number> {
  const { rows } = await client.query<{ price_cents: number }>(
    "select price_cents from public.booking_rooms where booking_id = $1",
    [bookingId],
  );
  return rows[0].price_cents;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "room-price-admin@demo.local");
  await createUser(CAFE, "room-price-cafe@demo.local");

  hotelId = await createHotel(client, "room-price-hotel", "Hotel Precios Propios");
  await client.query(
    "update public.hotels set published = true, status = 'active' where id = $1",
    [hotelId],
  );
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, CAFE, "cafeteria");

  const categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'standard', 'Estándar', 10000, 0, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;

  roomPlainId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order)
       values ($1, $2, 'P-101', 1) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  roomPremiumId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order, base_price_cents, extra_guest_cents)
       values ($1, $2, 'P-201', 2, 25000, 5000) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;

  // Bloquear la habitación común en las fechas web para que la reserva web
  // tome la premium (2099-03-01 a 03-03).
  await client.query(
    `insert into public.room_blocks (hotel_id, room_id, check_in, check_out, reason)
     values ($1, $2, '2099-03-01', '2099-03-03', 'Prueba precio propio')`,
    [hotelId, roomPlainId],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotelId]);
  await client.query("delete from public.guests where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_blocks where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_categories where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, CAFE],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, CAFE]]);
  await client.end();
});

describe("precio propio por habitación (0090)", () => {
  it("manual: la habitación premium se cobra a su precio propio", async () => {
    const bookingId = await asUserCommitting(ADMIN, async (c) => {
      const r = await c.query<{ create_booking: string }>(
        `select public.create_booking(
           p_hotel_id := $1::uuid, p_check_in := '2099-01-01'::date,
           p_check_out := '2099-01-03'::date, p_room_ids := array[$2::uuid],
           p_guest_name := 'Huésped Precio', p_guest_email := 'precio@demo.local'
         ) as create_booking`,
        [hotelId, roomPremiumId],
      );
      return r.rows[0].create_booking;
    });
    expect(await roomPrice(bookingId)).toBe(50000); // 25000 × 2 noches
  });

  it("manual: sin override se cobra el de la categoría", async () => {
    const bookingId = await asUserCommitting(ADMIN, async (c) => {
      const r = await c.query<{ create_booking: string }>(
        `select public.create_booking(
           p_hotel_id := $1::uuid, p_check_in := '2099-01-01'::date,
           p_check_out := '2099-01-03'::date, p_room_ids := array[$2::uuid],
           p_guest_name := 'Huésped Precio', p_guest_email := 'precio2@demo.local'
         ) as create_booking`,
        [hotelId, roomPlainId],
      );
      return r.rows[0].create_booking;
    });
    expect(await roomPrice(bookingId)).toBe(20000); // 10000 × 2
  });

  it("web: con la común bloqueada, toma la premium con base y extra propios", async () => {
    const { rows: cats } = await client.query<{ id: string }>(
      "select id from public.room_categories where hotel_id = $1 and code = 'standard'",
      [hotelId],
    );
    const bookingId = await asServiceCommitting(async (c) => {
      const r = await c.query<{ create_web_booking_server: string }>(
        `select public.create_web_booking_server(
           p_hotel_id := $1::uuid, p_check_in := '2099-03-01'::date,
           p_check_out := '2099-03-03'::date, p_category_id := $2::uuid,
           p_rooms := 1, p_guest_name := 'Web Precio',
           p_guest_email := 'webprecio@demo.local', p_guest_phone := null,
           p_adults := 2
         ) as create_web_booking_server`,
        [hotelId, cats[0].id],
      );
      return r.rows[0].create_web_booking_server;
    });
    // (25000 base + 5000 extra propio) × 2 noches
    expect(await roomPrice(bookingId)).toBe(60000);
  });

  it("set_room_prices: rooms.edit puede; sin permiso no; negativos no", async () => {
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_room_prices($1::uuid, 30000, null)", [roomPremiumId]),
    );
    const { rows } = await client.query<{ base_price_cents: number }>(
      "select base_price_cents from public.rooms where id = $1",
      [roomPremiumId],
    );
    expect(rows[0].base_price_cents).toBe(30000);

    const codePerm = await expectSqlError(() =>
      asUserCommitting(CAFE, (c) =>
        c.query("select public.set_room_prices($1::uuid, 1, null)", [roomPremiumId]),
      ),
    );
    expect(codePerm).toBe("42501");

    const codeNeg = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.set_room_prices($1::uuid, -5, null)", [roomPremiumId]),
      ),
    );
    expect(codeNeg).toBe("23514");

    // H3: mensaje en UTF-8 correcto cuando la habitación no existe.
    let notFound = "";
    try {
      await asUserCommitting(ADMIN, (c) =>
        c.query("select public.set_room_prices($1::uuid, 1, null)", ["00000000-0000-4000-8000-000000000000"]),
      );
    } catch (error) {
      notFound = (error as { message?: string }).message ?? "";
    }
    expect(notFound).toBe("Habitación no encontrada");

    // Limpiar el override vuelve a la categoría.
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_room_prices($1::uuid, null, null)", [roomPremiumId]),
    );
    const { rows: cleared } = await client.query<{ base_price_cents: number | null }>(
      "select base_price_cents from public.rooms where id = $1",
      [roomPremiumId],
    );
    expect(cleared[0].base_price_cents).toBeNull();
  });
});
