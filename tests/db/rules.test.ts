import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let roomCorta: string;
let roomLarga: string;
let roomFinde: string;
let roomSalida: string;
let roomHereda: string;

const USER_ADMIN = "11111111-3333-4333-8333-111111111111";

// 2027-01-01 es viernes (isodow 5).
// 2027-01-04 es lunes (isodow 1).

beforeAll(async () => {
  client = await superuserClient();

  await client.query(
    `insert into auth.users (id, email) values ($1, 'rules@demo.local') on conflict (id) do nothing`,
    [USER_ADMIN],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [USER_ADMIN],
  );

  hotel = await createHotel(client, "rules-test-c", "Hotel Reglas");
  await addMember(client, hotel, USER_ADMIN, "hotel_admin");

  // Regla por defecto del hotel: estadía mínima 3 noches (solo la hereda "hereda").
  await client.query(
    `update public.hotels set settings = '{"min_stay": 3}'::jsonb where id = $1`,
    [hotel],
  );

  // Categorías con reglas explícitas.
  const corta = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, min_stay) values ($1, 'Corta', 'corta', 2) returning id`,
    [hotel],
  );
  roomCorta = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'c-1') returning id`,
      [hotel, corta.rows[0].id],
    )
  ).rows[0].id;

  const larga = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, min_stay, max_stay) values ($1, 'Larga', 'larga', 1, 3) returning id`,
    [hotel],
  );
  roomLarga = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'c-2') returning id`,
      [hotel, larga.rows[0].id],
    )
  ).rows[0].id;

  const finde = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, min_stay, checkin_days) values ($1, 'Finde', 'finde', 1, ARRAY[6,7]::smallint[]) returning id`,
    [hotel],
  );
  roomFinde = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'c-3') returning id`,
      [hotel, finde.rows[0].id],
    )
  ).rows[0].id;

  const salida = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, min_stay, checkout_days) values ($1, 'Salida', 'salida', 1, ARRAY[6,7]::smallint[]) returning id`,
    [hotel],
  );
  roomSalida = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'c-4') returning id`,
      [hotel, salida.rows[0].id],
    )
  ).rows[0].id;

  // Categoría sin reglas: hereda el min_stay = 3 del hotel.
  const hereda = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code) values ($1, 'Hereda', 'hereda') returning id`,
    [hotel],
  );
  roomHereda = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'c-5') returning id`,
      [hotel, hereda.rows[0].id],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotel]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotel]);
  await client.query("delete from public.guests where hotel_id = $1", [hotel]);
  await client.query("delete from public.room_blocks where hotel_id = $1", [hotel]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotel]);
  await client.query("delete from public.room_categories where hotel_id = $1", [hotel]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotel]);
  await client.query("delete from public.roles where hotel_id = $1", [hotel]);
  await client.query("delete from public.profiles where id = $1", [USER_ADMIN]);
  await client.query("delete from auth.users where id = $1", [USER_ADMIN]);
  await client.end();
});

async function createBooking(
  roomIds: string[],
  checkIn: string,
  checkOut: string,
): Promise<string> {
  return asUserCommitting(USER_ADMIN, async (c) => {
    const r = await c.query<{ booking_id: string }>(
      `select public.create_booking(
         $1::uuid, $2::date, $3::date, $4::uuid[], null, 'Huésped Reglas', null, null,
         1, 0, 'phone', 'confirmed', null, null
       ) as booking_id`,
      [hotel, checkIn, checkOut, roomIds],
    );
    return r.rows[0].booking_id;
  });
}

describe("reglas de estadía", () => {
  it("rechaza una estadía menor a la mínima", async () => {
    const code = await expectSqlError(() =>
      createBooking([roomCorta], "2027-01-02", "2027-01-03"),
    );
    expect(code).toBe("23514");
  });

  it("rechaza una estadía mayor a la máxima", async () => {
    const code = await expectSqlError(() =>
      createBooking([roomLarga], "2027-01-02", "2027-01-06"),
    );
    expect(code).toBe("23514");
  });

  it("rechaza un ingreso en un día no permitido", async () => {
    // Lunes 2027-01-04 (isodow 1) no está en [6,7].
    const code = await expectSqlError(() =>
      createBooking([roomFinde], "2027-01-04", "2027-01-05"),
    );
    expect(code).toBe("23514");
  });

  it("rechaza una salida en un día no permitido", async () => {
    // Salida lunes 2027-01-04 (isodow 1) no está en [6,7].
    const code = await expectSqlError(() =>
      createBooking([roomSalida], "2027-01-01", "2027-01-04"),
    );
    expect(code).toBe("23514");
  });

  it("hereda la regla del hotel cuando la categoría no la define", async () => {
    const code = await expectSqlError(() =>
      createBooking([roomHereda], "2027-01-02", "2027-01-04"),
    );
    expect(code).toBe("23514");
  });

  it("permite una reserva dentro de las reglas", async () => {
    // 3 noches satisface el min_stay heredado (3) y no tiene otras reglas.
    const id = await createBooking([roomHereda], "2027-01-02", "2027-01-05");
    expect(id).toBeTruthy();
  });
});
