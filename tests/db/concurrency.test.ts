import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let room: string;

const USER_ADMIN = "11111111-4444-4444-8444-111111111111";

beforeAll(async () => {
  client = await superuserClient();

  await client.query(
    `insert into auth.users (id, email) values ($1, 'conc@demo.local') on conflict (id) do nothing`,
    [USER_ADMIN],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [USER_ADMIN],
  );

  hotel = await createHotel(client, "conc-test", "Hotel Concurrencia");
  await addMember(client, hotel, USER_ADMIN, "hotel_admin");

  room = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, 'x-1') returning id`,
      [hotel],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotel]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotel]);
  await client.query("delete from public.guests where hotel_id = $1", [hotel]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotel]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotel]);
  await client.query("delete from public.roles where hotel_id = $1", [hotel]);
  await client.query("delete from public.profiles where id = $1", [USER_ADMIN]);
  await client.query("delete from auth.users where id = $1", [USER_ADMIN]);
  await client.end();
});

async function createBooking(guestName: string): Promise<string> {
  return asUserCommitting(USER_ADMIN, async (c) => {
    const r = await c.query<{ booking_id: string }>(
      `select public.create_booking(
         $1::uuid, $2::date, $3::date, $4::uuid[], null, $5::text, null, null,
         1, 0, 'phone', 'confirmed', null, null
       ) as booking_id`,
      [hotel, "2027-05-01", "2027-05-03", [room], guestName],
    );
    return r.rows[0].booking_id;
  });
}

describe("prevención de sobreventa bajo concurrencia", () => {
  it("de varios intentos simultáneos sobre la misma habitación, solo uno gana", async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) => createBooking(`Concurrente ${i}`)),
    );

    const succeeded = attempts.filter((a) => a.status === "fulfilled");
    const failed = attempts.filter((a) => a.status === "rejected");

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(4);

    const failedCodes = failed.map(
      (a) => (a as PromiseRejectedResult).reason?.code,
    );
    // Bajo concurrencia, un intento puede rechazarse por exclusión (23P01) o por
    // deadlock detectado (40P01); ambos son rechazos correctos.
    expect(
      failedCodes.every((code) => code === "23P01" || code === "40P01"),
    ).toBe(true);
  });

  it("la restricción de exclusión rechaza inserciones directas concurrentes", async () => {
    const b1 = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out)
       values ($1, 'CONC-1', '2027-05-10', '2027-05-12') returning id`,
      [hotel],
    );
    const b2 = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out)
       values ($1, 'CONC-2', '2027-05-11', '2027-05-13') returning id`,
      [hotel],
    );

    const c1 = await superuserClient();
    const c2 = await superuserClient();
    try {
      const results = await Promise.allSettled([
        c1.query(
          `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
           values ($1, $2, $3, '2027-05-10', '2027-05-12', 'confirmed')`,
          [b1.rows[0].id, hotel, room],
        ),
        c2.query(
          `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
           values ($1, $2, $3, '2027-05-11', '2027-05-13', 'confirmed')`,
          [b2.rows[0].id, hotel, room],
        ),
      ]);

      const succeeded = results.filter((r) => r.status === "fulfilled");
      const failed = results.filter((r) => r.status === "rejected");

      expect(succeeded.length).toBe(1);
      expect(failed.length).toBe(1);
      // Bajo concurrencia, una inserción se rechaza por exclusión (23P01) o por
      // deadlock detectado (40P01); ambos son rechazos correctos.
      expect(["23P01", "40P01"]).toContain(
        (failed[0] as PromiseRejectedResult).reason?.code,
      );
    } finally {
      await c1.end();
      await c2.end();
    }
  });
});
