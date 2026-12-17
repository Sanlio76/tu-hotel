import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Aviso de limpieza al hacer check-out (0144, M14): la habitación del tramo
 * vigente queda «por limpiar» (0113) y se crea una notificación interna
 * tipo 'housekeeping'. Con settings.checkout_marks_dirty=false no hay
 * marcado ni aviso.
 */

let client: Client;
let hotelId: string;
let todayStr: string;

const ADMIN = "84000040-0040-4800-8400-000000000040";
const RECEP = "84000041-0041-4800-8400-000000000041";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

async function makeStay(code: string, roomCode: string): Promise<{ bookingId: string; roomId: string }> {
  const { rows: room } = await client.query<{ id: string }>(
    `insert into public.rooms (hotel_id, code, clean_status) values ($1, $2, 'clean') returning id`,
    [hotelId, roomCode],
  );
  const { rows: bk } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents, status)
     values ($1, $2, $3, $4, 10000, 'checked_in') returning id`,
    [hotelId, code, todayStr, addDays(todayStr, 2)],
  );
  await client.query(
    `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
     values ($1, $2, $3, $4, $5, 10000, 'confirmed')`,
    [bk[0].id, hotelId, room[0].id, todayStr, addDays(todayStr, 2)],
  );
  return { bookingId: bk[0].id, roomId: room[0].id };
}

async function checkout(user: string, bookingId: string) {
  await asUserCommitting(user, (c) =>
    c.query("select public.check_out_booking($1, 'Saldo por transferencia (prueba)')", [bookingId]),
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "clean-admin@demo.local");
  await createUser(RECEP, "clean-recep@demo.local");
  hotelId = await createHotel(client, "clean-hotel", "Hotel Limpieza");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  const { rows } = await client.query<{ d: string }>("select public._hotel_today($1)::text as d", [hotelId]);
  todayStr = rows[0].d;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.notifications where hotel_id = $1", [hotelId]);
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.end();
});

describe("check_out_booking + aviso de limpieza (0144)", () => {
  it("marca la habitación por limpiar y crea la notificación housekeeping", async () => {
    const { bookingId, roomId } = await makeStay("QA-CLEAN-OK", "QA-C1");

    await checkout(RECEP, bookingId);

    const { rows: room } = await client.query<{ clean_status: string }>(
      "select clean_status from public.rooms where id = $1",
      [roomId],
    );
    expect(room[0].clean_status).toBe("dirty");

    const { rows: notices } = await client.query<{ title: string; body: string | null }>(
      "select title, body from public.notifications where hotel_id = $1 and type = 'housekeeping'",
      [hotelId],
    );
    expect(notices).toHaveLength(1);
    expect(notices[0].title).toBe("Habitación por limpiar");
    expect(notices[0].body).toContain("QA-C1");
    expect(notices[0].body).toContain("QA-CLEAN-OK");
  });

  it("con checkout_marks_dirty=false no marca ni avisa", async () => {
    await client.query(
      `update public.hotels set settings = coalesce(settings, '{}'::jsonb) || '{"checkout_marks_dirty": false}'::jsonb where id = $1`,
      [hotelId],
    );
    const { bookingId, roomId } = await makeStay("QA-CLEAN-OFF", "QA-C2");

    await checkout(RECEP, bookingId);

    const { rows: room } = await client.query<{ clean_status: string }>(
      "select clean_status from public.rooms where id = $1",
      [roomId],
    );
    expect(room[0].clean_status).toBe("clean");

    const { rows: notices } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.notifications where hotel_id = $1 and type = 'housekeeping' and body like '%QA-C2%'",
      [hotelId],
    );
    expect(notices[0].n).toBe(0);
  });
});
