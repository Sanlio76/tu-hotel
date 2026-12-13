import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let otro: string;
let today: string;
const rooms: Record<string, string> = {};

const RECEP = "f1f1f1f1-f1f1-4f1f-8f1f-911000000001";
const LIMPIEZA = "f1f1f1f1-f1f1-4f1f-8f1f-911000000002";
const RECEP_OTRO = "f1f1f1f1-f1f1-4f1f-8f1f-911000000003";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(`insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`, [
    id,
  ]);
}

const day = (n: number) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

let seq = 0;
/** Reserva en casa: llegó hace `before` noches y se queda `after` más, a $1000/noche. */
async function inHouse(roomCode: string, before: number, after: number, status = "checked_in") {
  seq += 1;
  const nights = before + after;
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, status, total_cents)
     values ($1, 'TR-' || $2, $3, $4, $5, $6) returning id`,
    [hotel, String(seq), day(-before), day(after), status, nights * 100000],
  );
  const line = await client.query<{ id: string }>(
    `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [rows[0].id, hotel, rooms[roomCode], day(-before), day(after), nights * 100000],
  );
  return { bookingId: rows[0].id, lineId: line.rows[0].id };
}

async function lines(bookingId: string) {
  const { rows } = await client.query(
    `select r.code, br.check_in::text, br.check_out::text, br.price_cents
       from public.booking_rooms br join public.rooms r on r.id = br.room_id
      where br.booking_id = $1 order by br.check_in`,
    [bookingId],
  );
  return rows;
}

const transfer = (lineId: string, room: string, reason = "Filtración en el baño") =>
  `select public.transfer_booking_room('${lineId}', '${rooms[room]}', '${reason}')`;

beforeAll(async () => {
  client = await superuserClient();
  await createUser(RECEP, "tr-recep@demo.local");
  await createUser(LIMPIEZA, "tr-limpieza@demo.local");
  await createUser(RECEP_OTRO, "tr-otro@demo.local");
  hotel = await createHotel(client, "tr-a", "Hotel Traslado");
  otro = await createHotel(client, "tr-b", "Hotel Traslado B");
  await addMember(client, hotel, RECEP, "reception");
  await addMember(client, hotel, LIMPIEZA, "housekeeping");
  await addMember(client, otro, RECEP_OTRO, "reception");
  const cat = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, base_price_cents) values ($1, 'Doble', 'doble', 100000) returning id`,
    [hotel],
  );
  for (const code of ["201", "202", "203", "204", "205", "206", "207", "208", "209", "210"]) {
    rooms[code] = (
      await client.query<{ id: string }>(
        `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, $3) returning id`,
        [hotel, cat.rows[0].id, code],
      )
    ).rows[0].id;
  }
  today = (await client.query("select public._hotel_today($1)::text as d", [hotel])).rows[0].d;
});

afterAll(async () => {
  if (!client) return;
  const ids = [hotel, otro];
  for (const t of ["room_blocks", "booking_rooms", "bookings", "maintenance_tickets", "rooms", "room_categories", "memberships"]) {
    await client.query(`delete from public.${t} where hotel_id = any($1::uuid[])`, [ids]);
  }
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[RECEP, LIMPIEZA, RECEP_OTRO]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[RECEP, LIMPIEZA, RECEP_OTRO]]);
  await client.end();
});

describe("traslado de huéspedes en casa por tramos (0110)", () => {
  it("parte la estadía: lo cumplido queda, lo restante pasa; total sin cambios", async () => {
    const b = await inHouse("201", 2, 3);
    const result = await asUserCommitting(RECEP, async (c) => (await c.query(transfer(b.lineId, "202"))).rows[0]);
    expect(result.transfer_booking_room).toMatchObject({ from_room_code: "201", to_room_code: "202", split: true });
    expect(await lines(b.bookingId)).toEqual([
      { code: "201", check_in: day(-2), check_out: day(0), price_cents: 200000 },
      { code: "202", check_in: day(0), check_out: day(3), price_cents: 300000 },
    ]);
    const { rows } = await client.query(
      "select b.total_cents, b.check_in::text, b.check_out::text, r.clean_status from public.bookings b, public.rooms r where b.id = $1 and r.id = $2",
      [b.bookingId, rooms["201"]],
    );
    expect(rows[0]).toEqual({ total_cents: 500000, check_in: day(-2), check_out: day(3), clean_status: "dirty" });
    const audit = await client.query(
      `select detail->>'reason' as reason, detail->>'to_room_code' as to_room from public.audit_log
        where action = 'transfer' and entity_id = $1`,
      [b.bookingId],
    );
    expect(audit.rows).toEqual([{ reason: "Filtración en el baño", to_room: "202" }]);
  });

  it("si llegó hoy, cambia la habitación de toda la línea", async () => {
    const b = await inHouse("203", 0, 2);
    await asUserCommitting(RECEP, (c) => c.query(transfer(b.lineId, "204")));
    expect(await lines(b.bookingId)).toEqual([
      { code: "204", check_in: day(0), check_out: day(2), price_cents: 200000 },
    ]);
  });

  it("no traslada a una habitación ocupada, bloqueada o de otro hotel", async () => {
    const b = await inHouse("205", 1, 2);
    // 202 ya tiene el tramo trasladado del primer caso.
    expect(await expectSqlError(() => asUser(RECEP, (c) => c.query(transfer(b.lineId, "202"))))).toBe("23P01");
    await client.query(
      `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out) values ($1, $2, 'Pintura', $3, $4)`,
      [hotel, rooms["201"], day(1), day(2)],
    );
    expect(await expectSqlError(() => asUser(RECEP, (c) => c.query(transfer(b.lineId, "201"))))).toBe("23P01");
    expect(
      await expectSqlError(() => asUser(RECEP_OTRO, (c) => c.query(transfer(b.lineId, "203")))),
    ).toBe("42501");
  });

  it("pide motivo, permiso de Recepción y reserva en casa", async () => {
    const confirmada = await inHouse("206", 1, 1, "confirmed");
    expect(await expectSqlError(() => asUser(RECEP, (c) => c.query(transfer(confirmada.lineId, "208"))))).toBe("23514");
    const enCasa = await inHouse("207", 3, 1);
    expect(await expectSqlError(() => asUser(RECEP, (c) => c.query(transfer(enCasa.lineId, "208", "  "))))).toBe(
      "23514",
    );
    expect(await expectSqlError(() => asUser(LIMPIEZA, (c) => c.query(transfer(enCasa.lineId, "208"))))).toBe(
      "42501",
    );
    // Misma habitación.
    expect(await expectSqlError(() => asUser(RECEP, (c) => c.query(transfer(enCasa.lineId, "207"))))).toBe("23514");
  });

  it("se puede enlazar a la incidencia de mantenimiento del mismo hotel", async () => {
    const b = await inHouse("209", 1, 4);
    const ticket = await client.query<{ id: string }>(
      `insert into public.maintenance_tickets (hotel_id, room_id, description) values ($1, $2, 'Aire roto') returning id`,
      [hotel, rooms["209"]],
    );
    await asUserCommitting(RECEP, (c) =>
      c.query("select public.transfer_booking_room($1, $2, 'Aire roto', $3, $4)", [
        b.lineId,
        rooms["210"],
        day(2),
        ticket.rows[0].id,
      ]),
    );
    const { rows } = await client.query(
      `select detail->>'maintenance_ticket_id' as t from public.audit_log where action = 'transfer' and entity_id = $1`,
      [b.bookingId],
    );
    expect(rows[0].t).toBe(ticket.rows[0].id);
    expect((await lines(b.bookingId)).map((l) => l.code)).toEqual(["209", "210"]);
  });
});
