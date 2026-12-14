import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let room1: string;
let room2: string;

const ADMIN = "c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1";
const CAFE = "c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2";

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

async function insertBooking(args: {
  code: string;
  origin: string;
  status: string;
  checkIn: string;
  checkOut: string;
  total: number;
  room: string;
}) {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, origin, status, total_cents)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [hotelId, args.code, args.checkIn, args.checkOut, args.origin, args.status, args.total],
  );
  const bookingId = rows[0].id;
  // La cancelada no lleva línea (chocaría con la restricción de solapamiento).
  if (args.status !== "cancelled") {
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
       values ($1, $2, $3, $4, $5, $6, 'confirmed')`,
      [bookingId, hotelId, args.room, args.checkIn, args.checkOut, args.total],
    );
  }
  return bookingId;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "owner-admin@demo.local");
  await createUser(CAFE, "owner-cafe@demo.local");

  hotelId = await createHotel(client, "owner-a", "Hotel Dueño A");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, CAFE, "cafeteria");

  room1 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '101') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  room2 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '102') returning id`,
      [hotelId],
    )
  ).rows[0].id;

  // B1 web: 2027-01-01→04 (3 noches, $300)
  await insertBooking({ code: "OWN-1", origin: "web", status: "confirmed", checkIn: "2027-01-01", checkOut: "2027-01-04", total: 30000, room: room1 });
  // B2 panel: 2027-01-03→05 (2 noches, $200)
  await insertBooking({ code: "OWN-2", origin: "phone", status: "checked_out", checkIn: "2027-01-03", checkOut: "2027-01-05", total: 20000, room: room2 });
  // B3 cancelada con ingreso en el rango.
  await insertBooking({ code: "OWN-3", origin: "web", status: "cancelled", checkIn: "2027-01-02", checkOut: "2027-01-03", total: 10000, room: room1 });
  // B4 pendiente: no cuenta como vendida.
  await insertBooking({ code: "OWN-4", origin: "web", status: "pending", checkIn: "2027-01-01", checkOut: "2027-01-02", total: 10000, room: room2 });
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, CAFE],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [ADMIN, CAFE],
  ]);
  await client.end();
});

type Metrics = {
  rooms: number;
  available_room_nights: number;
  revenue_cents: number;
  nights_sold: number;
  bookings_count: number;
  occupancy_pct: number;
  adr_cents: number;
  revpar_cents: number;
  cancellations: number;
  avg_stay_nights: number;
  by_origin: Array<{ origin: string; bookings: number; nights: number; revenue_cents: number }>;
  daily: Array<{ day: string; occupied: number; occupancy_pct: number }>;
  previous: { nights_sold: number; occupancy_pct: number };
};

async function metrics(userId: string): Promise<Metrics> {
  return asUser(userId, async (c) => {
    const r = await c.query<{ owner_metrics: Metrics }>(
      "select public.owner_metrics($1::uuid, '2027-01-01'::date, '2027-01-03'::date) as owner_metrics",
      [hotelId],
    );
    return r.rows[0].owner_metrics;
  });
}

describe("indicadores del dueño (0075)", () => {
  it("calcula ocupación, ADR, RevPAR, noches, cancelaciones, estadía, origen y diario", async () => {
    const m = await metrics(ADMIN);
    expect(m.rooms).toBe(2);
    expect(m.available_room_nights).toBe(6);
    expect(m.nights_sold).toBe(4);
    expect(m.bookings_count).toBe(2);
    expect(Number(m.occupancy_pct)).toBeCloseTo(66.67, 1);
    // Ingreso prorrateado: B1 $300 + B2 $100 (1 de 2 noches en rango).
    expect(Number(m.revenue_cents)).toBe(40000);
    expect(Number(m.adr_cents)).toBe(10000);
    expect(Number(m.revpar_cents)).toBe(6667);
    expect(m.cancellations).toBe(1);
    expect(Number(m.avg_stay_nights)).toBeCloseTo(2.5, 1);

    const byOrigin = Object.fromEntries(m.by_origin.map((o) => [o.origin, o]));
    expect(byOrigin.web?.nights).toBe(3);
    expect(Number(byOrigin.web?.revenue_cents)).toBe(30000);
    expect(byOrigin.phone?.nights).toBe(1);
    expect(Number(byOrigin.phone?.revenue_cents)).toBe(10000);

    expect(m.daily.map((d) => d.occupied)).toEqual([1, 1, 2]);
    expect(m.daily.map((d) => Number(d.occupancy_pct))).toEqual([50, 50, 100]);
    expect(m.previous.nights_sold).toBe(0);
  });

  it("sin reports.view se rechaza", async () => {
    const code = await expectSqlError(() => metrics(CAFE));
    expect(code).toBe("42501");
  });
});

describe("indicadores del dueño: cada habitación y noche una sola vez (0124, E.143)", () => {
  let hotelB: string;
  const OWNER_B = "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3";

  async function room(code: string) {
    return (
      await client.query<{ id: string }>(
        `insert into public.rooms (hotel_id, code) values ($1, $2) returning id`,
        [hotelB, code],
      )
    ).rows[0].id;
  }

  async function booking(code: string, origin: string, status: string, checkIn: string, checkOut: string, total: number) {
    return (
      await client.query<{ id: string }>(
        `insert into public.bookings (hotel_id, code, check_in, check_out, origin, status, total_cents)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [hotelB, code, checkIn, checkOut, origin, status, total],
      )
    ).rows[0].id;
  }

  async function line(bookingId: string, roomId: string, checkIn: string, checkOut: string, status: string) {
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
       values ($1, $2, $3, $4, $5, 0, $6)`,
      [bookingId, hotelB, roomId, checkIn, checkOut, status],
    );
  }

  beforeAll(async () => {
    await createUser(OWNER_B, "owner-b-admin@demo.local");
    hotelB = await createHotel(client, "owner-b", "Hotel Dueño B");
    await addMember(client, hotelB, OWNER_B, "hotel_admin");
    const r201 = await room("201");
    const r202 = await room("202");
    const r203 = await room("203");

    // Se fue antes: el check-out liberó su línea, pero conserva las fechas 01→05.
    const early = await booking("OWNB-1", "web", "checked_out", "2027-02-01", "2027-02-05", 40000);
    await line(early, r201, "2027-02-01", "2027-02-05", "cancelled");
    // La 201 se revendió el 02 y 03.
    const resold = await booking("OWNB-2", "phone", "confirmed", "2027-02-02", "2027-02-04", 20000);
    await line(resold, r201, "2027-02-02", "2027-02-04", "confirmed");
    // Una reserva con dos habitaciones: su ingreso cuenta una vez.
    const multi = await booking("OWNB-3", "walk_in", "confirmed", "2027-02-01", "2027-02-03", 30000);
    await line(multi, r202, "2027-02-01", "2027-02-03", "confirmed");
    await line(multi, r203, "2027-02-01", "2027-02-03", "confirmed");
  });

  afterAll(async () => {
    await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelB]);
    await client.query("delete from public.bookings where hotel_id = $1", [hotelB]);
    await client.query("delete from public.rooms where hotel_id = $1", [hotelB]);
    await client.query("delete from public.memberships where hotel_id = $1", [hotelB]);
    await client.query("delete from public.roles where hotel_id = $1", [hotelB]);
    await client.query("delete from public.profiles where id = $1", [OWNER_B]);
    await client.query("delete from auth.users where id = $1", [OWNER_B]);
  });

  it("no cuenta dos veces la habitación revendida ni el ingreso de una reserva de varias habitaciones", async () => {
    const m = await asUser(OWNER_B, async (c) => {
      const r = await c.query<{ owner_metrics: Metrics }>(
        "select public.owner_metrics($1::uuid, '2027-02-01'::date, '2027-02-04'::date) as owner_metrics",
        [hotelB],
      );
      return r.rows[0].owner_metrics;
    });

    // 201: 01–04 (4) · 202: 01–02 (2) · 203: 01–02 (2). Antes daba 10.
    expect(m.nights_sold).toBe(8);
    expect(m.available_room_nights).toBe(12);
    expect(Number(m.occupancy_pct)).toBeCloseTo(66.67, 1);
    // La serie por día suma lo mismo que las noches vendidas.
    expect(m.daily.map((d) => d.occupied)).toEqual([3, 3, 1, 1]);
    expect(m.daily.reduce((sum, d) => sum + d.occupied, 0)).toBe(m.nights_sold);

    // Ingreso: 400 + 200 + 300 (la de dos habitaciones, una sola vez).
    expect(Number(m.revenue_cents)).toBe(90000);
    expect(Number(m.adr_cents)).toBe(11250);

    // Las noches de la 201 revendidas van a la venta activa.
    const byOrigin = Object.fromEntries(m.by_origin.map((o) => [o.origin, o]));
    expect(byOrigin.web?.nights).toBe(2);
    expect(byOrigin.phone?.nights).toBe(2);
    expect(byOrigin.walk_in?.nights).toBe(4);
    expect(Number(byOrigin.walk_in?.revenue_cents)).toBe(30000);
    expect(byOrigin.walk_in?.bookings).toBe(1);
    expect(m.by_origin.reduce((sum, o) => sum + Number(o.nights), 0)).toBe(m.nights_sold);
    expect(m.by_origin.reduce((sum, o) => sum + Number(o.revenue_cents), 0)).toBe(Number(m.revenue_cents));
  });
});
