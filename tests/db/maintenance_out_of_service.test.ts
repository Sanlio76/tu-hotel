import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let otro: string;
let room1: string;
let room2: string;
let roomOtro: string;
let today: string;

const ADMIN = "dddddddd-dddd-4ddd-8ddd-910800000001";
const ADMIN_OTRO = "dddddddd-dddd-4ddd-8ddd-910800000002";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(`insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`, [
    id,
  ]);
}

async function addRoom(hotelId: string, code: string) {
  const cat = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, base_price_cents)
     values ($1, 'Cat ' || $2, 'cat-' || $2, 10000) returning id`,
    [hotelId, code],
  );
  const room = await client.query<{ id: string }>(
    `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, $3) returning id`,
    [hotelId, cat.rows[0].id, code],
  );
  return room.rows[0].id;
}

const plus = (n: number) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return `'${d.toISOString().slice(0, 10)}'::date`;
};

function insertOos(roomId: string, from: number, until: number, desc = "Pérdida de agua") {
  return `insert into public.maintenance_tickets (hotel_id, room_id, description, out_of_service, oos_from, oos_until)
          values ($1, '${roomId}', '${desc}', true, ${plus(from)}, ${plus(until)}) returning id, room_block_id`;
}

async function block(id: string) {
  const { rows } = await client.query(
    "select check_in::text, check_out::text, reason from public.room_blocks where id = $1",
    [id],
  );
  return rows[0] as { check_in: string; check_out: string; reason: string } | undefined;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "oos-admin@demo.local");
  await createUser(ADMIN_OTRO, "oos-otro@demo.local");
  hotel = await createHotel(client, "oos-a", "Hotel OOS");
  otro = await createHotel(client, "oos-b", "Hotel OOS B");
  await addMember(client, hotel, ADMIN, "hotel_admin");
  await addMember(client, otro, ADMIN_OTRO, "hotel_admin");
  room1 = await addRoom(hotel, "101");
  room2 = await addRoom(hotel, "102");
  roomOtro = await addRoom(otro, "201");
  today = (await client.query("select public._hotel_today($1)::text as d", [hotel])).rows[0].d;
});

afterAll(async () => {
  if (!client) return;
  const ids = [hotel, otro];
  await client.query("delete from public.maintenance_tickets where hotel_id = any($1::uuid[])", [ids]);
  for (const t of ["room_blocks", "booking_rooms", "bookings", "guests", "rooms", "room_categories", "memberships"]) {
    await client.query(`delete from public.${t} where hotel_id = any($1::uuid[])`, [ids]);
  }
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, ADMIN_OTRO]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, ADMIN_OTRO]]);
  await client.end();
});

describe("mantenimiento fuera de servicio (0108)", () => {
  it("una incidencia común no crea bloqueo", async () => {
    await asUser(ADMIN, async (c) => {
      const { rows } = await c.query(
        `insert into public.maintenance_tickets (hotel_id, room_id, description) values ($1, $2, 'Foco quemado')
         returning room_block_id, out_of_service`,
        [hotel, room1],
      );
      expect(rows[0]).toEqual({ room_block_id: null, out_of_service: false });
    });
  });

  it("fuera de servicio crea el bloqueo con su motivo y frena las reservas", async () => {
    const blockId = await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query(insertOos(room2, 1, 4), [hotel]);
      return rows[0].room_block_id as string;
    });
    expect((await block(blockId))?.reason).toBe("Fuera de servicio: Pérdida de agua");
    const err = await expectSqlError(() =>
      asUser(ADMIN, (c) =>
        c.query(
          `select public.create_booking($1, ${plus(2)}, ${plus(3)}, array[$2]::uuid[], null, 'QA', null, null)`,
          [hotel, room2],
        ),
      ),
    );
    expect(err).toBe("23P01");
  });

  it("valida habitación, fechas y hotel", async () => {
    const bad = (sql: string, params: unknown[]) => expectSqlError(() => asUser(ADMIN, (c) => c.query(sql, params)));
    // Sin habitación.
    expect(
      await bad(
        `insert into public.maintenance_tickets (hotel_id, description, out_of_service, oos_from, oos_until)
         values ($1, 'X', true, ${plus(0)}, ${plus(1)})`,
        [hotel],
      ),
    ).toBe("23514");
    // Hasta anterior a desde, y desde en el pasado.
    expect(await bad(insertOos(room1, 3, 2), [hotel])).toBe("23514");
    expect(await bad(insertOos(room1, -1, 2), [hotel])).toBe("23514");
    // Habitación de otro hotel.
    expect(await bad(insertOos(roomOtro, 0, 2), [hotel])).toBe("23503");
  });

  it("no se edita el fuera de servicio una vez creado", async () => {
    await asUser(ADMIN, async (c) => {
      const { rows } = await c.query(insertOos(room1, 0, 2), [hotel]);
      const err = await c
        .query(`update public.maintenance_tickets set oos_until = oos_until + 5 where id = $1`, [rows[0].id])
        .then(() => null)
        .catch((e: { code?: string }) => e.code);
      expect(err).toBe("23514");
    });
  });

  it("resolver antes de que empiece borra el bloqueo; ya empezado, termina hoy", async () => {
    let future: { id: string; room_block_id: string };
    let started: { id: string; room_block_id: string };
    await asUserCommitting(ADMIN, async (c) => {
      future = (await c.query(insertOos(room1, 5, 8, "Pintura"), [hotel])).rows[0];
      started = (await c.query(insertOos(room1, 0, 6, "Aire"), [hotel])).rows[0];
    });
    // Simula que el bloqueo empezó hace dos días.
    await client.query("update public.room_blocks set check_in = check_in - 2 where id = $1", [started!.room_block_id]);

    await asUserCommitting(ADMIN, async (c) => {
      await c.query(`update public.maintenance_tickets set status = 'done', resolved_at = now() where id = $1`, [
        future!.id,
      ]);
      await c.query(`update public.maintenance_tickets set status = 'done', resolved_at = now() where id = $1`, [
        started!.id,
      ]);
    });

    expect(await block(future!.room_block_id)).toBeUndefined();
    const { rows: t } = await client.query("select room_block_id from public.maintenance_tickets where id = $1", [
      future!.id,
    ]);
    expect(t[0].room_block_id).toBeNull();
    expect((await block(started!.room_block_id))?.check_out).toBe(today);

    const { rows: audit } = await client.query(
      `select count(*)::int as n from public.audit_log where hotel_id = $1 and action = 'release' and entity = 'room_block'
       and entity_id = any($2::text[])`,
      [hotel, [future!.room_block_id, started!.room_block_id]],
    );
    expect(audit[0].n).toBe(2);
  });

  it("avisa las reservas que ya estaban en esas fechas, solo a su hotel", async () => {
    let bookingId = "";
    await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query(
        `select public.create_booking($1, ${plus(10)}, ${plus(12)}, array[$2]::uuid[], null, 'QA Conflicto', null, null) as id`,
        [hotel, room2],
      );
      bookingId = rows[0].id;
    });
    const { rows: code } = await client.query("select code from public.bookings where id = $1", [bookingId]);
    let ticketId = "";
    await asUserCommitting(ADMIN, async (c) => {
      ticketId = (await c.query(insertOos(room2, 9, 11, "Humedad"), [hotel])).rows[0].id;
    });
    await asUser(ADMIN, async (c) => {
      const { rows } = await c.query("select * from public.maintenance_ticket_conflicts($1)", [ticketId]);
      expect(rows.map((r) => r.code)).toEqual([code[0].code]);
    });
    expect(
      await expectSqlError(() =>
        asUser(ADMIN_OTRO, (c) => c.query("select * from public.maintenance_ticket_conflicts($1)", [ticketId])),
      ),
    ).toBe("42501");
  });
});
