import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser } from "./helpers";
import { superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Corte de día por zona del hotel en SQL (0150): `revenue_report` y
 * `cash_close_report` deben atribuir los pagos/ventas al día local del hotel.
 * Se siembran movimientos a las 23:30 y 00:10 locales de dos hoteles con
 * zonas distintas (Argentina UTC−3 y Kiritimati UTC+14): si el corte fuera
 * UTC o estuviera fijo en Argentina, las aserciones de Kiritimati fallan.
 */

let client: Client;
let hotelAr: string;
let hotelKiri: string;

const ADMIN_AR = "87000040-0040-4800-8700-000000000040";
const ADMIN_KIRI = "87000041-0041-4800-8700-000000000041";
const TZ_AR = "America/Argentina/Buenos_Aires";
const TZ_KIRI = "Pacific/Kiritimati";
const DAY1 = "2027-03-01";
const DAY2 = "2027-03-02";

async function createUser(id: string, email: string) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

async function makeBooking(hotelId: string, code: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents)
     values ($1, $2, '2027-03-01', '2027-03-03', 100000) returning id`,
    [hotelId, code],
  );
  return rows[0].id;
}

/** Pago con created_at en el día local indicado, a la hora local indicada. */
async function makePaymentAt(
  hotelId: string,
  bookingId: string,
  amountCents: number,
  tz: string,
  localDay: string,
  localTime: string,
) {
  await client.query(
    `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type, created_at)
     values ($1, $2, $3, 'ARS', 'cash', 'deposit',
             ($4::date::timestamp at time zone $5) + $6::interval)`,
    [hotelId, bookingId, amountCents, localDay, tz, localTime],
  );
}

async function makeSaleAt(
  hotelId: string,
  pointId: string,
  number: number,
  totalCents: number,
  tz: string,
  localDay: string,
  localTime: string,
) {
  await client.query(
    `insert into public.pos_sales (hotel_id, point_id, number, status, payment_method, total_cents, created_at)
     values ($1, $2, $3, 'paid', 'cash', $4,
             ($5::date::timestamp at time zone $6) + $7::interval)`,
    [hotelId, pointId, number, totalCents, localDay, tz, localTime],
  );
}

async function collected(user: string, hotel: string, day: string): Promise<number> {
  const { rows } = await asUser(user, (c) =>
    c.query<{ collected_cents: string }>(
      "select collected_cents from public.revenue_report($1, $2, $2)",
      [hotel, day],
    ),
  );
  return Number(rows[0].collected_cents);
}

async function arqueoCash(user: string, hotel: string, day: string): Promise<number> {
  const { rows } = await asUser(user, (c) =>
    c.query<{ cents: number }>(
      "select coalesce(sum(cents),0)::int as cents from public.cash_close_report($1, $2) where method = 'cash'",
      [hotel, day],
    ),
  );
  return Number(rows[0].cents);
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN_AR, "daybounds-ar@demo.local");
  await createUser(ADMIN_KIRI, "daybounds-kiri@demo.local");
  hotelAr = await createHotel(client, "daybounds-ar", "Hotel AR");
  hotelKiri = await createHotel(client, "daybounds-kiri", "Hotel Kiritimati");
  await client.query("update public.hotels set timezone = $1 where id = $2", [TZ_KIRI, hotelKiri]);
  await addMember(client, hotelAr, ADMIN_AR, "hotel_admin");
  await addMember(client, hotelKiri, ADMIN_KIRI, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.pos_sales where hotel_id = any($1::uuid[])", [
    [hotelAr, hotelKiri],
  ]);
  await client.query("delete from public.pos_points where hotel_id = any($1::uuid[])", [
    [hotelAr, hotelKiri],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelAr, hotelKiri],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelAr, hotelKiri],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN_AR, ADMIN_KIRI],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN_AR, ADMIN_KIRI]]);
  await client.end();
});

describe("corte de día por zona del hotel (0150)", () => {
  it("Argentina: 23:30 cae el día local y 00:10 el siguiente, en revenue_report y en el arqueo", async () => {
    const booking = await makeBooking(hotelAr, "QA-DAY-AR");
    await makePaymentAt(hotelAr, booking, 1111, TZ_AR, DAY1, "23 hours 30 minutes");
    await makePaymentAt(hotelAr, booking, 2222, TZ_AR, DAY2, "10 minutes");

    const { rows: point } = await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Caja QA') returning id`,
      [hotelAr],
    );
    await makeSaleAt(hotelAr, point[0].id, 8801, 3333, TZ_AR, DAY1, "23 hours 30 minutes");
    await makeSaleAt(hotelAr, point[0].id, 8802, 4444, TZ_AR, DAY2, "10 minutes");

    expect(await collected(ADMIN_AR, hotelAr, DAY1)).toBe(1111);
    expect(await collected(ADMIN_AR, hotelAr, DAY2)).toBe(2222);
    // Arqueo: pagos + ventas POS cobradas del día local.
    expect(await arqueoCash(ADMIN_AR, hotelAr, DAY1)).toBe(1111 + 3333);
    expect(await arqueoCash(ADMIN_AR, hotelAr, DAY2)).toBe(2222 + 4444);
  });

  it("Kiritimati (UTC+14): el corte sigue la zona configurada, no AR ni UTC", async () => {
    const booking = await makeBooking(hotelKiri, "QA-DAY-KIRI");
    await makePaymentAt(hotelKiri, booking, 5555, TZ_KIRI, DAY1, "23 hours 30 minutes");
    await makePaymentAt(hotelKiri, booking, 6666, TZ_KIRI, DAY2, "10 minutes");

    // Con corte UTC ambos pagos caerían el 2027-03-01 (09:30Z y 10:10Z);
    // con corte AR también (ambos dentro del 01/03 argentino).
    expect(await collected(ADMIN_KIRI, hotelKiri, DAY1)).toBe(5555);
    expect(await collected(ADMIN_KIRI, hotelKiri, DAY2)).toBe(6666);
    expect(await arqueoCash(ADMIN_KIRI, hotelKiri, DAY1)).toBe(5555);
    expect(await arqueoCash(ADMIN_KIRI, hotelKiri, DAY2)).toBe(6666);
  });
});
