import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let roomId: string;
let bookingId: string;
let otherRoomId: string;

const RECEP_A = "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1";
const CAFE_A = "a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2";
const ADMIN_B = "a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3";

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

function createNote(
  userId: string,
  args: {
    hotelId?: string;
    body: string;
    roomId?: string | null;
    bookingId?: string | null;
    priority?: string;
  },
) {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ create_shift_note: string }>(
      "select public.create_shift_note($1::uuid, $2, $3::uuid, $4::uuid, $5) as create_shift_note",
      [
        args.hotelId ?? hotelA,
        args.body,
        args.roomId ?? null,
        args.bookingId ?? null,
        args.priority ?? "normal",
      ],
    );
    return r.rows[0].create_shift_note;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(RECEP_A, "notes-recep-a@demo.local");
  await createUser(CAFE_A, "notes-cafe-a@demo.local");
  await createUser(ADMIN_B, "notes-admin-b@demo.local");

  hotelA = await createHotel(client, "notes-a", "Hotel Novedades A");
  hotelB = await createHotel(client, "notes-b", "Hotel Novedades B");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelA, CAFE_A, "cafeteria");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");

  roomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '101') returning id`,
      [hotelA],
    )
  ).rows[0].id;
  otherRoomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '201') returning id`,
      [hotelB],
    )
  ).rows[0].id;
  bookingId = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out, status)
       values ($1, 'NOTES-1', '2027-01-01', '2027-01-03', 'confirmed') returning id`,
      [hotelA],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.shift_notes where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [RECEP_A, CAFE_A, ADMIN_B],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [RECEP_A, CAFE_A, ADMIN_B],
  ]);
  await client.end();
});

describe("libro de novedades (0074)", () => {
  it("recepción crea notas (normal e importante con habitación/reserva)", async () => {
    const normalId = await createNote(RECEP_A, {
      body: "Falta reponer café en la recepción",
    });
    const importantId = await createNote(RECEP_A, {
      body: "La habitación 101 pierde agua",
      roomId,
      bookingId,
      priority: "important",
    });

    const { rows } = await client.query<{
      id: string;
      body: string;
      priority: string;
      created_by: string;
    }>(
      "select id, body, priority, created_by from public.shift_notes where id = any($1::uuid[]) order by created_at",
      [[normalId, importantId]],
    );
    expect(rows).toHaveLength(2);
    expect(rows[1].priority).toBe("important");
    expect(rows[1].created_by).toBe(RECEP_A);
  });

  it("cafetería no puede crear ni ver notas; el otro hotel tampoco", async () => {
    const createDenied = await expectSqlError(() =>
      createNote(CAFE_A, { body: "Intento de nota" }),
    );
    expect(createDenied).toBe("42501");

    const cafeSees = await asUser(CAFE_A, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*)::text as count from public.shift_notes where hotel_id = $1",
        [hotelA],
      );
      return Number(r.rows[0].count);
    });
    expect(cafeSees).toBe(0);

    const otherSees = await asUser(ADMIN_B, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*)::text as count from public.shift_notes where hotel_id = $1",
        [hotelA],
      );
      return Number(r.rows[0].count);
    });
    expect(otherSees).toBe(0);
  });

  it("una habitación de otro hotel se rechaza al crear", async () => {
    const code = await expectSqlError(() =>
      createNote(RECEP_A, { body: "Habitación ajena", roomId: otherRoomId }),
    );
    expect(code).toBe("23514");
  });

  it("resolver: cafetería no; recepción sí, una sola vez y con auditoría", async () => {
    const noteId = await createNote(RECEP_A, {
      body: "Nota para resolver",
      priority: "important",
    });

    const denied = await expectSqlError(() =>
      asUserCommitting(CAFE_A, (c) =>
        c.query("select public.resolve_shift_note($1::uuid)", [noteId]),
      ),
    );
    expect(denied).toBe("42501");

    await asUserCommitting(RECEP_A, (c) =>
      c.query("select public.resolve_shift_note($1::uuid)", [noteId]),
    );

    const { rows } = await client.query<{
      resolved_at: string | null;
      resolved_by: string | null;
    }>("select resolved_at, resolved_by from public.shift_notes where id = $1", [noteId]);
    expect(rows[0].resolved_at).not.toBeNull();
    expect(rows[0].resolved_by).toBe(RECEP_A);

    const again = await expectSqlError(() =>
      asUserCommitting(RECEP_A, (c) =>
        c.query("select public.resolve_shift_note($1::uuid)", [noteId]),
      ),
    );
    expect(again).toBe("23514");
  });
});
