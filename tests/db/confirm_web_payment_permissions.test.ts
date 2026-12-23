import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asAnon,
  asServiceCommitting,
  asUser,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * 0155: `confirm_web_payment` es SECURITY DEFINER sin control interno de
 * permisos. Debe ser invocable SOLO por service_role (el webhook, tras
 * validar firma y el pago contra Mercado Pago). Un usuario autenticado —
 * incluso administrador del propio hotel — o anon recibe 42501 y nada se
 * escribe; service_role confirma la reserva y registra el pago, y un
 * reintento del mismo pago no duplica.
 */

let client: Client;
let hotelId: string;
let bookingId: string;

const ADMIN = "c5150000-0015-4155-8155-000000000015";
const GUEST_USER = "c5150000-0016-4155-8155-000000000016";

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
  await createUser(ADMIN, "cwp-admin@demo.local");
  await createUser(GUEST_USER, "cwp-guest@demo.local");
  hotelId = await createHotel(client, "cwp-permisos-qa", "Hotel CWP");
  await client.query("update public.hotels set published = true where id = $1", [hotelId]);
  await addMember(client, hotelId, ADMIN, "hotel_admin");

  const cat = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, base_price_cents)
     values ($1, 'Doble QA', 'cwp-doble', 50000) returning id`,
    [hotelId],
  );
  const room = await client.query<{ id: string }>(
    `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '101') returning id`,
    [hotelId, cat.rows[0].id],
  );
  const guest = await client.query<{ id: string }>(
    `insert into public.guests (hotel_id, full_name, email)
     values ($1, 'Huésped CWP', 'cwp@demo.local') returning id`,
    [hotelId],
  );
  const booking = await client.query<{ id: string }>(
    `insert into public.bookings
       (hotel_id, code, guest_id, check_in, check_out, adults, children, status,
        total_cents, deposit_cents, origin, expires_at)
     values ($1, 'CWP-0155', $2, '2027-05-01', '2027-05-03', 1, 0, 'pending',
             100000, 30000, 'web', now() + interval '1 day')
     returning id`,
    [hotelId, guest.rows[0].id],
  );
  bookingId = booking.rows[0].id;
  await client.query(
    `insert into public.booking_rooms
       (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
     values ($1, $2, $3, '2027-05-01', '2027-05-03', 100000, 'pending')`,
    [bookingId, hotelId, room.rows[0].id],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_categories where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, GUEST_USER]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, GUEST_USER]]);
  await client.end();
});

async function paymentCount(): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    "select count(*)::int as n from public.payments where booking_id = $1",
    [bookingId],
  );
  return rows[0].n;
}

describe("confirm_web_payment solo service_role (0155)", () => {
  it("el ACL efectivo es solo service_role (ni authenticated, ni anon, ni PUBLIC)", async () => {
    const { rows } = await client.query<{ grantees: string }>(`
      select string_agg(distinct case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end, ',') as grantees
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      left join aclexplode(p.proacl) a on a.privilege_type = 'EXECUTE'
      where n.nspname = 'public'
        and p.proname = 'confirm_web_payment'
        and pg_get_function_identity_arguments(p.oid) like 'p_booking_id uuid%'`);
    const grantees = new Set((rows[0]?.grantees ?? "").split(",").filter(Boolean));
    expect(grantees.has("service_role")).toBe(true);
    expect(grantees.has("authenticated")).toBe(false);
    expect(grantees.has("anon")).toBe(false);
    expect(grantees.has("PUBLIC")).toBe(false);
  });

  it("un usuario autenticado (aunque sea admin del hotel) no puede llamarla y nada se escribe", async () => {
    for (const caller of [ADMIN, GUEST_USER]) {
      const code = await expectSqlError(() =>
        asUser(caller, (c) =>
          c.query("select public.confirm_web_payment($1::uuid, 30000, 'mp-cwp-0155')", [bookingId]),
        ),
      );
      expect(code).toBe("42501");
    }
    const { rows } = await client.query<{ status: string }>(
      "select status from public.bookings where id = $1",
      [bookingId],
    );
    expect(rows[0].status).toBe("pending");
    expect(await paymentCount()).toBe(0);
  });

  it("anon tampoco puede llamarla", async () => {
    const code = await expectSqlError(() =>
      asAnon((c) =>
        c.query("select public.confirm_web_payment($1::uuid, 30000, 'mp-cwp-0155')", [bookingId]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("service_role (el camino del webhook) confirma, registra el pago y el reintento no duplica", async () => {
    await asServiceCommitting((c) =>
      c.query("select public.confirm_web_payment($1::uuid, 30000, 'mp-cwp-0155')", [bookingId]),
    );
    const { rows } = await client.query<{ status: string }>(
      "select status from public.bookings where id = $1",
      [bookingId],
    );
    expect(rows[0].status).toBe("confirmed");
    expect(await paymentCount()).toBe(1);

    // Reintento del webhook con el mismo pago: idempotente, sin duplicar.
    await asServiceCommitting((c) =>
      c.query("select public.confirm_web_payment($1::uuid, 30000, 'mp-cwp-0155')", [bookingId]),
    );
    expect(await paymentCount()).toBe(1);
  });
});
