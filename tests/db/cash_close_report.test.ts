import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Arqueo diario por hotel (0143, M14): suma cobros del día por método
 * (pagos de reserva netos de anulaciones del día + ventas POS cobradas),
 * en la zona horaria del hotel. Permiso reports.view.
 */

let client: Client;
let hotelA: string;
let hotelB: string;
let todayStr: string;

const ADMIN = "83000040-0040-4800-8300-000000000040";
const CONTENT = "83000042-0042-4800-8300-000000000042";
const OTHER = "83000043-0043-4800-8300-000000000043";
const PLATFORM = "83000044-0044-4800-8300-000000000044";
const MISSING = "83000099-0099-4800-8300-000000000099";

async function createUser(id: string, email: string, platformAdmin = false) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', $2) on conflict (id) do update set is_platform_admin = $2`,
    [id, platformAdmin],
  );
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

async function makeBooking(hotelId: string, code: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents)
     values ($1, $2, '2027-03-01', '2027-03-03', 100000) returning id`,
    [hotelId, code],
  );
  return rows[0].id;
}

async function makePayment(
  hotelId: string,
  bookingId: string,
  amountCents: number,
  method: string,
  dayOffset = 0,
): Promise<string> {
  const day = addDays(todayStr, dayOffset);
  const { rows } = await client.query<{ id: string }>(
    `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type, created_at)
     values ($1, $2, $3, 'ARS', $4, 'deposit', ($5::date)::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '12 hours')
     returning id`,
    [hotelId, bookingId, amountCents, method, day],
  );
  return rows[0].id;
}

async function arqueo(user: string, hotel: string, date: string) {
  const { rows } = await asUser(user, (c) =>
    c.query<{ method: string; cents: number; movements: number }>(
      "select method, cents, movements from public.cash_close_report($1, $2)",
      [hotel, date],
    ),
  );
  return rows;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "cash-admin@demo.local");
  await createUser(CONTENT, "cash-content@demo.local");
  await createUser(OTHER, "cash-other@demo.local");
  await createUser(PLATFORM, "cash-platform@demo.local", true);
  hotelA = await createHotel(client, "cash-hotel", "Hotel Arqueo");
  hotelB = await createHotel(client, "cash-otro", "Hotel Arqueo Otro");
  await addMember(client, hotelA, ADMIN, "hotel_admin");
  await addMember(client, hotelA, CONTENT, "content");
  await addMember(client, hotelB, OTHER, "hotel_admin");
  const { rows } = await client.query<{ d: string }>(
    "select (now() at time zone 'America/Argentina/Buenos_Aires')::date::text as d",
  );
  todayStr = rows[0].d;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.pos_sales where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.pos_points where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  // payments/bookings quedan (inmutables; base efímera).
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, CONTENT, OTHER, PLATFORM]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, CONTENT, OTHER, PLATFORM]]);
  await client.end();
});

describe("cash_close_report (0143)", () => {
  it("suma por método: pagos netos de anulaciones + ventas POS cobradas del día", async () => {
    const bookingA = await makeBooking(hotelA, "QA-CASH-A");
    await makePayment(hotelA, bookingA, 10000, "cash");
    const toVoid = await makePayment(hotelA, bookingA, 3000, "cash");
    await makePayment(hotelA, bookingA, 5000, "transfer");
    await makePayment(hotelA, bookingA, 7777, "cash", -1); // ayer: fuera del arqueo

    // Anulación real por RPC (resta el día que se anula, hoy): -3000 en cash.
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.void_booking_payment($1, 'Error de tipeo arqueo')", [toVoid]),
    );

    // Venta POS cobrada en efectivo hoy.
    const { rows: point } = await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Caja QA') returning id`,
      [hotelA],
    );
    await client.query(
      `insert into public.pos_sales (hotel_id, point_id, number, status, payment_method, total_cents, created_at)
       values ($1, $2, 9901, 'paid', 'cash', 2000,
               ($3::date)::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '12 hours')`,
      [hotelA, point[0].id, todayStr],
    );
    // Venta cargada a la habitación: no es plata en caja hoy.
    await client.query(
      `insert into public.pos_sales (hotel_id, point_id, number, status, payment_method, booking_id, total_cents, created_at)
       values ($1, $2, 9902, 'charged', null, $4, 9999,
               ($3::date)::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '12 hours')`,
      [hotelA, point[0].id, todayStr, bookingA],
    );

    // Pago de otro hotel el mismo día: no suma.
    const bookingB = await makeBooking(hotelB, "QA-CASH-B");
    await makePayment(hotelB, bookingB, 8888, "cash");

    const rows = await arqueo(ADMIN, hotelA, todayStr);
    const byMethod = new Map(rows.map((r) => [r.method, r]));
    expect(Number(byMethod.get("cash")?.cents)).toBe(12000);
    expect(Number(byMethod.get("cash")?.movements)).toBe(4);
    expect(Number(byMethod.get("transfer")?.cents)).toBe(5000);
    expect(Number(byMethod.get("transfer")?.movements)).toBe(1);
    expect(rows).toHaveLength(2);
  });

  it("permisos: sin reports.view y otro hotel 42501; hotel inexistente (plataforma) P0002", async () => {
    expect(await expectSqlError(() => arqueo(CONTENT, hotelA, todayStr))).toBe("42501");
    expect(await expectSqlError(() => arqueo(OTHER, hotelA, todayStr))).toBe("42501");
    expect(await expectSqlError(() => arqueo(PLATFORM, MISSING, todayStr))).toBe("P0002");
  });
});
