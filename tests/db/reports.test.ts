import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let room1: string;
let room2: string;
let room3: string;

const USER_ADMIN = "11111111-aaaa-4aaa-8aaa-dddddddddddd";
const USER_HOUSE = "22222222-bbbb-4bbb-8bbb-dddddddddddd";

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

  await createUser(USER_ADMIN, "reports-a@demo.local");
  await createUser(USER_HOUSE, "reports-house@demo.local");

  hotelA = await createHotel(client, "reports-a", "Hotel Reportes");
  await addMember(client, hotelA, USER_ADMIN, "hotel_admin");
  await addMember(client, hotelA, USER_HOUSE, "housekeeping");

  room1 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '101') returning id`,
      [hotelA],
    )
  ).rows[0].id;
  room2 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '102') returning id`,
      [hotelA],
    )
  ).rows[0].id;
  room3 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '103') returning id`,
      [hotelA],
    )
  ).rows[0].id;

  // Reserva 1: 2 habitaciones, 2 noches.
  const b1 = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents, status)
     values ($1, 'R-1', '2027-03-01', '2027-03-03', 200000, 'confirmed') returning id`,
    [hotelA],
  );
  for (const room of [room1, room2]) {
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
       values ($1, $2, $3, '2027-03-01', '2027-03-03', 'confirmed')`,
      [b1.rows[0].id, hotelA, room],
    );
  }
  await client.query(
    `insert into public.payments (hotel_id, booking_id, amount_cents, method, type, created_at)
     values ($1, $2, 100000, 'cash', 'deposit', '2027-03-01 10:00:00+00')`,
    [hotelA, b1.rows[0].id],
  );

  // Reserva 2: 1 habitación, 1 noche.
  const b2 = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents, status)
     values ($1, 'R-2', '2027-03-02', '2027-03-03', 50000, 'confirmed') returning id`,
    [hotelA],
  );
  await client.query(
    `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
     values ($1, $2, $3, '2027-03-02', '2027-03-03', 'confirmed')`,
    [b2.rows[0].id, hotelA, room3],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelA]);
  // Las reservas quedan referenciadas por el pago inmutable: en la base efímera se dejan.
  await client.query("delete from public.rooms where hotel_id = $1", [hotelA]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelA]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelA]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [USER_ADMIN, USER_HOUSE],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [USER_ADMIN, USER_HOUSE],
  ]);
  await client.end();
});

describe("reportes", () => {
  it("calcula la ocupación por día", async () => {
    const rows = await asUser(USER_ADMIN, async (c) => {
      const r = await c.query<{ day: string; occupied: string; total: string }>(
        `select day, occupied, total from public.occupancy_report($1::uuid, '2027-03-01', '2027-03-02')
         order by day`,
        [hotelA],
      );
      return r.rows;
    });

    expect(Number(rows[0].occupied)).toBe(2); // 01: 2 habitaciones
    expect(Number(rows[1].occupied)).toBe(3); // 02: 3 habitaciones
    expect(Number(rows[0].total)).toBe(3);
  });

  it("calcula ingresos y cobros", async () => {
    const row = await asUser(USER_ADMIN, async (c) => {
      const r = await c.query<{ revenue_cents: string; collected_cents: string }>(
        `select revenue_cents, collected_cents from public.revenue_report($1::uuid, '2027-03-01', '2027-03-02')`,
        [hotelA],
      );
      return r.rows[0];
    });

    expect(Number(row.revenue_cents)).toBe(250000);
    expect(Number(row.collected_cents)).toBe(100000);
  });

  it("calcula llegadas y salidas", async () => {
    const rows = await asUser(USER_ADMIN, async (c) => {
      const r = await c.query<{ day: string; arrivals: string; departures: string }>(
        `select day, arrivals, departures from public.arrivals_departures($1::uuid, '2027-03-01', '2027-03-02')
         order by day`,
        [hotelA],
      );
      return r.rows;
    });

    expect(Number(rows[0].arrivals)).toBe(1); // 01: reserva 1
    expect(Number(rows[1].arrivals)).toBe(1); // 02: reserva 2
  });

  it("calcula la tarifa media (ADR)", async () => {
    const adr = await asUser(USER_ADMIN, async (c) => {
      const r = await c.query<{ adr_report: string }>(
        `select public.adr_report($1::uuid, '2027-03-01', '2027-03-02')`,
        [hotelA],
      );
      return Number(r.rows[0].adr_report);
    });

    // 250000 / (2*2 + 1*1) = 50000
    expect(adr).toBe(50000);
  });

  it("housekeeping no puede consultar reportes", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_HOUSE, (c) =>
        c.query(
          `select * from public.occupancy_report($1::uuid, '2027-03-01', '2027-03-02')`,
          [hotelA],
        ),
      ),
    );
    expect(code).toBe("42501");
  });

  it("acepta un rango de 366 días inclusive", async () => {
    const row = await asUser(USER_ADMIN, async (c) => {
      const r = await c.query(
        `select * from public.revenue_report($1::uuid, '2028-01-01', '2028-12-31')`,
        [hotelA],
      );
      return r.rows[0];
    });

    expect(row).toBeDefined();
  });

  it("rechaza un rango mayor a 366 días", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN, (c) =>
        c.query(
          `select * from public.occupancy_report($1::uuid, '2028-01-01', '2029-01-01')`,
          [hotelA],
        ),
      ),
    );
    expect(code).toBe("23514");
  });

  it("rechaza un rango con la fecha desde posterior a la hasta", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN, (c) =>
        c.query(
          `select * from public.revenue_report($1::uuid, '2027-03-02', '2027-03-01')`,
          [hotelA],
        ),
      ),
    );
    expect(code).toBe("23514");
  });
});
