import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asServiceCommitting,
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let hotelBId: string;
let catId: string;
let room103: string;
let primaryGuestId: string;

const ADMIN = "76767676-7676-4767-8767-767676767676";
const HOUSEKEEPING = "70000001-0001-4700-8700-000000000001";
const EMAIL = "principal@demo.local";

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

async function insertGuest(
  hotel: string,
  name: string,
  email: string | null,
  phone: string | null = null,
  document: string | null = null,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.guests (hotel_id, full_name, email, phone, document)
     values ($1, $2, $3, $4, $5) returning id`,
    [hotel, name, email, phone, document],
  );
  return rows[0].id;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "dedup-admin@demo.local");
  await createUser(HOUSEKEEPING, "dedup-house@demo.local");

  hotelId = await createHotel(client, "dedup-a", "Hotel Dedup A");
  hotelBId = await createHotel(client, "dedup-b", "Hotel Dedup B");
  await client.query("update public.hotels set published = true where id = $1", [
    hotelId,
  ]);
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, HOUSEKEEPING, "housekeeping");

  catId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code, base_price_cents)
       values ($1, 'Doble', 'doble', 50000) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  for (const code of ["101", "102"]) {
    await client.query(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, $3)`,
      [hotelId, catId, code],
    );
  }
  room103 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '103') returning id`,
      [hotelId, catId],
    )
  ).rows[0].id;

  primaryGuestId = await insertGuest(hotelId, "Huésped Principal", EMAIL);
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query("delete from public.guests where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query(
    "delete from public.room_categories where hotel_id = any($1::uuid[])",
    [[hotelId, hotelBId]],
  );
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelId, hotelBId],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, HOUSEKEEPING],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [ADMIN, HOUSEKEEPING],
  ]);
  await client.end();
});

describe("huéspedes sin duplicados por email (0067)", () => {
  it("rechaza un segundo huésped con el mismo email normalizado", async () => {
    const code = await expectSqlError(() =>
      asUser(ADMIN, (c) =>
        c.query(
          `insert into public.guests (hotel_id, full_name, email)
           values ($1, 'Duplicado', '  PRINCIPAL@demo.local ')`,
          [hotelId],
        ),
      ),
    );
    expect(code).toBe("23505");
  });

  it("permite homónimos sin email", async () => {
    await insertGuest(hotelId, "Sin Email", null);
    await insertGuest(hotelId, "Sin Email", null);

    const { rows } = await client.query<{ count: string }>(
      `select count(*)::text as count from public.guests
       where hotel_id = $1 and full_name = 'Sin Email' and email is null`,
      [hotelId],
    );
    expect(Number(rows[0].count)).toBe(2);
  });

  it("la reserva web reutiliza la ficha por email sin pisar sus datos", async () => {
    const bookingId = await asServiceCommitting(async (c) => {
      const r = await c.query<{ id: string }>(
        `select public.create_web_booking_server(
           $1::uuid, '2027-10-01'::date, '2027-10-03'::date, $2::uuid, 1,
           'Nombre Distinto', 'Principal@Demo.local', '999', null
         ) as id`,
        [hotelId, catId],
      );
      return r.rows[0].id;
    });

    const { rows } = await client.query<{
      guest_id: string;
      guest_count: string;
      full_name: string;
      phone: string | null;
    }>(
      `select b.guest_id, g.full_name, g.phone,
              (select count(*) from public.guests
               where hotel_id = $1 and lower(trim(email)) = $3)::text as guest_count
       from public.bookings b
       join public.guests g on g.id = b.guest_id
       where b.id = $2`,
      [hotelId, bookingId, EMAIL],
    );
    expect(rows[0].guest_id).toBe(primaryGuestId);
    expect(Number(rows[0].guest_count)).toBe(1);
    expect(rows[0].full_name).toBe("Huésped Principal");
    expect(rows[0].phone).toBeNull();
  });

  it("la reserva de panel reutiliza la ficha por email y completa el teléfono faltante", async () => {
    const bookingId = await asUserCommitting(ADMIN, async (c) => {
      const r = await c.query<{ id: string }>(
        `select public.create_booking(
           $1::uuid, '2027-11-01'::date, '2027-11-02'::date, array[$2::uuid], null,
           'Otro Nombre', 'principal@demo.local', '555-1234', 1, 0, 'phone', 'confirmed', null, null
         ) as id`,
        [hotelId, room103],
      );
      return r.rows[0].id;
    });

    const { rows } = await client.query<{ guest_id: string; phone: string | null; full_name: string }>(
      `select b.guest_id, g.phone, g.full_name
       from public.bookings b join public.guests g on g.id = b.guest_id
       where b.id = $1`,
      [bookingId],
    );
    expect(rows[0].guest_id).toBe(primaryGuestId);
    expect(rows[0].phone).toBe("555-1234");
    expect(rows[0].full_name).toBe("Huésped Principal");
  });

  it("merge_guests mueve las estadías, conserva datos faltantes y elimina la duplicada", async () => {
    const primary2 = await insertGuest(hotelId, "Segundo Principal", "segundo@demo.local");
    const dup2 = await insertGuest(
      hotelId,
      "Segundo Duplicado",
      null,
      "777-777",
      "DNI 777",
    );
    const { rows: bookingRows } = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status)
       values ($1, 'MERGE-1', $2, '2027-06-01', '2027-06-02', 'checked_out') returning id`,
      [hotelId, dup2],
    );

    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.merge_guests($1::uuid, $2::uuid)", [primary2, dup2]),
    );

    const { rows: primaryRows } = await client.query<{
      phone: string | null;
      document: string | null;
    }>("select phone, document from public.guests where id = $1", [primary2]);
    expect(primaryRows[0].phone).toBe("777-777");
    expect(primaryRows[0].document).toBe("DNI 777");

    const { rows: gone } = await client.query(
      "select id from public.guests where id = $1",
      [dup2],
    );
    expect(gone.length).toBe(0);

    const { rows: moved } = await client.query<{ guest_id: string }>(
      "select guest_id from public.bookings where id = $1",
      [bookingRows[0].id],
    );
    expect(moved[0].guest_id).toBe(primary2);
  });

  it("rechaza fusionar fichas de hoteles distintos y a quien no tiene guests.edit", async () => {
    const other = await insertGuest(hotelBId, "Del otro hotel", "otro@demo.local");

    const cross = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.merge_guests($1::uuid, $2::uuid)", [
          primaryGuestId,
          other,
        ]),
      ),
    );
    expect(cross).toBe("23514");

    const noPerm = await expectSqlError(() =>
      asUserCommitting(HOUSEKEEPING, (c) =>
        c.query("select public.merge_guests($1::uuid, $2::uuid)", [
          primaryGuestId,
          other,
        ]),
      ),
    );
    expect(noPerm).toBe("42501");
  });
});
