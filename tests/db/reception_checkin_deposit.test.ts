import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
const bookingIds: string[] = [];

const RECEP = "dededede-dede-4ded-8ded-911300000001";
const HOUSE = "dededede-dede-4ded-8ded-911300000002";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(`insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`, [id]);
}

async function seedBooking(code: string, status = "confirmed"): Promise<string> {
  const guest = await client.query<{ id: string }>(
    `insert into public.guests (hotel_id, full_name) values ($1, 'QA Seña') returning id`,
    [hotel],
  );
  const b = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
     values ($1, $2, $3, current_date, current_date + 2, $4, 100000) returning id`,
    [hotel, code, guest.rows[0].id, status],
  );
  bookingIds.push(b.rows[0].id);
  return b.rows[0].id;
}

function register(userId: string, bookingId: string, cents: number) {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ bal: number }>(
      "select public.register_booking_payment($1::uuid, $2, 'cash') as bal",
      [bookingId, cents],
    );
    return r.rows[0].bal;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(RECEP, "cd-recep@demo.local");
  await createUser(HOUSE, "cd-house@demo.local");
  hotel = await createHotel(client, "cd-a", "Hotel Seña");
  await addMember(client, hotel, RECEP, "reception");
  await addMember(client, hotel, HOUSE, "housekeeping");
});

afterAll(async () => {
  if (!client) return;
  // Los pagos son inmutables (ni DELETE del superuser): las reservas quedan en
  // la base efímera, que se descarta al terminar la suite (mismo criterio que
  // room_charges_first_stage: solo se retiran membresías/roles).
  await client.query(`delete from public.memberships where hotel_id = $1`, [hotel]);
  await client.query(`delete from public.roles where hotel_id = $1`, [hotel]);
  await client.end();
});

describe("seña del check-in por register_booking_payment (0141, orden de Recepción)", () => {
  it("con la reserva confirmada el tipo sale deposit y el saldo baja", async () => {
    const bookingId = await seedBooking("CD-1");
    const bal = await register(RECEP, bookingId, 30000);
    expect(bal).toBe(70000);
    const { rows } = await client.query<{ type: string; amount_cents: number; status: string }>(
      `select p.type, p.amount_cents, b.status
         from public.payments p join public.bookings b on b.id = p.booking_id
        where p.booking_id = $1`,
      [bookingId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "deposit", amount_cents: 30000, status: "confirmed" });

    // Recién después, el check-in: el pago ya registrado conserva su tipo.
    await asUserCommitting(RECEP, (c) =>
      c.query("select public.check_in_booking($1::uuid)", [bookingId]),
    );
    const after = await client.query<{ status: string; type: string }>(
      `select b.status, p.type from public.bookings b join public.payments p on p.booking_id = b.id
        where b.id = $1`,
      [bookingId],
    );
    expect(after.rows[0]).toMatchObject({ status: "checked_in", type: "deposit" });
  });

  it("importe mayor al saldo: rechazado, sin pago y sin check-in", async () => {
    const bookingId = await seedBooking("CD-2");
    const msg = await expectSqlError(() => register(RECEP, bookingId, 100001)).catch((e) => String(e));
    expect(msg).toContain("23514");
    const { rows } = await client.query<{ n: number; status: string }>(
      `select (select count(*)::int from public.payments where booking_id = $1) as n,
              (select status from public.bookings where id = $1) as status`,
      [bookingId],
    );
    expect(rows[0]).toMatchObject({ n: 0, status: "confirmed" });
  });

  it("sin permiso payments.create la RPC rechaza y no inserta", async () => {
    const bookingId = await seedBooking("CD-3");
    const code = await expectSqlError(() => register(HOUSE, bookingId, 10000));
    expect(code).toBe("42501");
    const { rows } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.payments where booking_id = $1",
      [bookingId],
    );
    expect(rows[0].n).toBe(0);
  });

  it("pago completo antes del check-in sale full (no deposit clavado)", async () => {
    const bookingId = await seedBooking("CD-4");
    await register(RECEP, bookingId, 100000);
    const { rows } = await client.query<{ type: string }>(
      "select type from public.payments where booking_id = $1",
      [bookingId],
    );
    expect(rows[0].type).toBe("full");
  });
});
