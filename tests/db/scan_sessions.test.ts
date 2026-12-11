import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let bookingId: string;
let checkinToken: string;

const RECEP_A = "90909090-9090-4909-8909-909090909090";
const ADMIN_B = "91919191-9191-4919-8919-919191919191";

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
  await createUser(RECEP_A, "scan-recep-a@demo.local");
  await createUser(ADMIN_B, "scan-admin-b@demo.local");

  hotelA = await createHotel(client, "scan-a", "Hotel Scan A");
  hotelB = await createHotel(client, "scan-b", "Hotel Scan B");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");

  const { rows } = await client.query<{ id: string; checkin_token: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, status)
     values ($1, 'QA-SCAN-1', '2027-01-01', '2027-01-03', 'confirmed')
     returning id, checkin_token`,
    [hotelA],
  );
  bookingId = rows[0].id;
  checkinToken = rows[0].checkin_token;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.reception_scan_sessions where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [RECEP_A, ADMIN_B],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [RECEP_A, ADMIN_B],
  ]);
  await client.end();
});

describe("sesiones de escaneo recepción↔celular (0071)", () => {
  it("recepción crea la sesión, el celular guarda el código y el otro hotel no la ve", async () => {
    const sessionId = await asUserCommitting(RECEP_A, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into public.reception_scan_sessions (hotel_id, created_by)
         values ($1, $2) returning id`,
        [hotelA, RECEP_A],
      );
      return r.rows[0].id;
    });
    expect(sessionId).toBeTruthy();

    // El otro hotel no ve la sesión.
    const seenByOther = await asUser(ADMIN_B, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*)::text as count from public.reception_scan_sessions where id = $1",
        [sessionId],
      );
      return Number(r.rows[0].count);
    });
    expect(seenByOther).toBe(0);

    // El celular (misma recepción) guarda el código escaneado.
    await asUserCommitting(RECEP_A, (c) =>
      c.query(
        "update public.reception_scan_sessions set scanned_code = 'QA-SCAN-1', scanned_at = now() where id = $1",
        [sessionId],
      ),
    );

    const seen = await asUser(RECEP_A, async (c) => {
      const r = await c.query<{ scanned_code: string }>(
        "select scanned_code from public.reception_scan_sessions where id = $1",
        [sessionId],
      );
      return r.rows[0]?.scanned_code;
    });
    expect(seen).toBe("QA-SCAN-1");
  });

  it("el token del pase resuelve el código solo para recepción del hotel", async () => {
    const code = await asUser(RECEP_A, async (c) => {
      const r = await c.query<{ reception_booking_code_by_token: string }>(
        "select public.reception_booking_code_by_token($1::uuid) as reception_booking_code_by_token",
        [checkinToken],
      );
      return r.rows[0].reception_booking_code_by_token;
    });
    expect(code).toBe("QA-SCAN-1");

    const denied = await expectSqlError(() =>
      asUserCommitting(ADMIN_B, (c) =>
        c.query("select public.reception_booking_code_by_token($1::uuid)", [checkinToken]),
      ),
    );
    expect(denied).toBe("42501");
    expect(bookingId).toBeTruthy();
  });
});
