import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let guestId: string;
const rooms: Record<string, string> = {};

const ADMIN = "cdcdcdcd-cdcd-4dcd-8dcd-911300000001";
const RECEP = "cdcdcdcd-cdcd-4dcd-8dcd-911300000002";

function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(`insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`, [id]);
}

async function booking(code: string, room: string, status: string, from: number, to: number) {
  const b = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
     values ($1, $2, $3, $4, $5, $6, 100000) returning id`,
    [hotel, code, guestId, day(from), day(to), status],
  );
  await client.query(
    `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
     values ($1, $2, $3, $4, $5, 100000, 'confirmed')`,
    [b.rows[0].id, hotel, rooms[room], day(from), day(to)],
  );
  return b.rows[0].id;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "nd-admin@demo.local");
  await createUser(RECEP, "nd-recep@demo.local");
  hotel = await createHotel(client, "nd-a", "Hotel Recepción");
  await addMember(client, hotel, ADMIN, "hotel_admin");
  await addMember(client, hotel, RECEP, "reception");
  // Fechas por UTC en las pruebas: la zona del hotel se fija igual.
  await client.query("update public.hotels set timezone = 'UTC' where id = $1", [hotel]);
  guestId = (
    await client.query<{ id: string }>(
      `insert into public.guests (hotel_id, full_name) values ($1, 'Lía Prueba') returning id`,
      [hotel],
    )
  ).rows[0].id;
  for (const code of ["301", "302", "303", "304"]) {
    rooms[code] = (
      await client.query<{ id: string }>(
        `insert into public.rooms (hotel_id, code) values ($1, $2) returning id`,
        [hotel, code],
      )
    ).rows[0].id;
  }
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotel]);
  await client.end();
});

describe("no-show, check-out y daños (0113, D-190)", () => {
  it("no-show pide motivo; se deshace si la habitación sigue libre", async () => {
    const id = await booking("ND-1", "301", "confirmed", 0, 2);
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.mark_no_show_with_reason($1, ' ')", [id])),
      ),
    ).toBe("23514");
    await asUserCommitting(RECEP, (c) =>
      c.query("select public.mark_no_show_with_reason($1, 'No llegó ni avisó')", [id]),
    );
    expect((await client.query("select status from public.bookings where id = $1", [id])).rows[0].status).toBe("no_show");

    await asUserCommitting(RECEP, (c) => c.query("select public.undo_no_show($1, 'Llegó tarde de madrugada')", [id]));
    expect((await client.query("select status from public.bookings where id = $1", [id])).rows[0].status).toBe("confirmed");
    expect(
      (await client.query("select status from public.booking_rooms where booking_id = $1", [id])).rows[0].status,
    ).toBe("confirmed");
    const audit = await client.query(
      "select detail from public.audit_log where entity_id = $1 and action = 'undo_no_show'",
      [id],
    );
    expect(audit.rows[0].detail).toMatchObject({ reason: "Llegó tarde de madrugada" });
  });

  it("no se deshace si la habitación ya se volvió a vender", async () => {
    const id = await booking("ND-2", "302", "confirmed", 0, 2);
    await asUserCommitting(RECEP, (c) => c.query("select public.mark_no_show_with_reason($1, 'No llegó')", [id]));
    await booking("ND-3", "302", "confirmed", 1, 3);
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.undo_no_show($1, 'Apareció')", [id])),
      ),
    ).toBe("23514");
  });

  it("el check-out deja la habitación «Por limpiar», salvo que el hotel lo desactive", async () => {
    const id = await booking("ND-4", "303", "checked_in", -2, 0);
    await client.query("update public.rooms set clean_status = 'clean' where id = $1", [rooms["303"]]);
    await asUserCommitting(RECEP, (c) => c.query("select public.check_out_booking($1, 'Sin saldo')", [id]));
    expect((await client.query("select clean_status from public.rooms where id = $1", [rooms["303"]])).rows[0].clean_status).toBe(
      "dirty",
    );

    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.set_hotel_reception_rules($1, false, 7)", [hotel])),
      ),
    ).toBe("42501");
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_hotel_reception_rules($1, false, 7)", [hotel]));
    const id2 = await booking("ND-5", "304", "checked_in", -1, 0);
    await client.query("update public.rooms set clean_status = 'clean' where id = $1", [rooms["304"]]);
    await asUserCommitting(RECEP, (c) => c.query("select public.check_out_booking($1, 'Sin saldo')", [id2]));
    expect((await client.query("select clean_status from public.rooms where id = $1", [rooms["304"]])).rows[0].clean_status).toBe(
      "clean",
    );
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_hotel_reception_rules($1, true, 7)", [hotel]));
  });

  it("daño posterior al check-out: encargado, motivo, incidencia de su habitación y dentro del plazo", async () => {
    const id = await booking("ND-6", "301", "checked_in", -3, -1);
    await asUserCommitting(RECEP, (c) => c.query("select public.check_out_booking($1, 'Sin saldo')", [id]));
    const ticket = (
      await client.query<{ id: string }>(
        `insert into public.maintenance_tickets (hotel_id, room_id, description) values ($1, $2, 'Lámpara rota') returning id`,
        [hotel, rooms["301"]],
      )
    ).rows[0].id;
    const otherTicket = (
      await client.query<{ id: string }>(
        `insert into public.maintenance_tickets (hotel_id, room_id, description) values ($1, $2, 'Otra') returning id`,
        [hotel, rooms["304"]],
      )
    ).rows[0].id;
    const call = (user: string, reason: string, t: string) =>
      asUserCommitting(user, async (c) =>
        (
          await c.query<{ id: string }>(
            "select public.add_post_checkout_charge($1, 'Lámpara', 450000, $2, $3) as id",
            [id, reason, t],
          )
        ).rows[0].id,
      );

    expect(await expectSqlError(() => call(RECEP, "Rota al salir", ticket))).toBe("42501");
    expect(await expectSqlError(() => call(ADMIN, " ", ticket))).toBe("23514");
    expect(await expectSqlError(() => call(ADMIN, "Rota al salir", otherTicket))).toBe("23514");
    const chargeId = await call(ADMIN, "Rota al salir", ticket);
    const { rows } = await client.query(
      "select post_checkout, maintenance_ticket_id, charge_reason, amount_cents from public.booking_charges where id = $1",
      [chargeId],
    );
    expect(rows[0]).toEqual({
      post_checkout: true,
      maintenance_ticket_id: ticket,
      charge_reason: "Rota al salir",
      amount_cents: 450000,
    });

    // Fuera de plazo: con 0 días ya no se permite.
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_hotel_reception_rules($1, true, 0)", [hotel]));
    expect(await expectSqlError(() => call(ADMIN, "Otra vez", ticket))).toBe("23514");

    // Una reserva en curso no admite este cargo.
    const live = await booking("ND-7", "303", "checked_in", -1, 4);
    expect(
      await expectSqlError(() =>
        asUser(ADMIN, (c) =>
          c.query("select public.add_post_checkout_charge($1, 'X', 100, 'Motivo', $2)", [live, ticket]),
        ),
      ),
    ).toBe("23514");
  });

  it("el no-show de un clic ya no se puede usar (0114)", async () => {
    const id = await booking("ND-UNCLIC", "304", "confirmed", 40, 41);
    const code = await expectSqlError(
      () => asUser(ADMIN, (c) => c.query("select public.mark_no_show($1)", [id])),
    );
    expect(code).toBe("42501");
  });
});
