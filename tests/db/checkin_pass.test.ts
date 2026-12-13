import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let otro: string;
let roomId: string;

const ADMIN = "eeeeeeee-eeee-4eee-8eee-910900000001";
const RECEP = "eeeeeeee-eeee-4eee-8eee-910900000002";
const ADMIN_OTRO = "eeeeeeee-eeee-4eee-8eee-910900000003";

type Pass = {
  ready: boolean;
  reason: string | null;
  paid_cents: number;
  deposit_cents: number | null;
  pay_at_hotel: boolean;
  hotel_pay_at_hotel: boolean;
};

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(`insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`, [
    id,
  ]);
}

let seq = 0;
/** Reserva directa (superusuario), en fechas propias para no superponerse. */
async function booking(status: string, depositCents: number | null) {
  seq += 1;
  const { rows } = await client.query<{ id: string; checkin_token: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, status, total_cents, deposit_cents, origin)
     values ($1, 'PS-' || $2, date '2031-01-01' + $3 * 3, date '2031-01-01' + $3 * 3 + 2, $4, 100000, $5, 'web')
     returning id, checkin_token`,
    [hotel, String(seq), seq, status, depositCents],
  );
  return rows[0];
}

async function pay(bookingId: string, cents: number) {
  await client.query(
    `insert into public.payments (hotel_id, booking_id, amount_cents, method, type) values ($1, $2, $3, 'cash', 'deposit')`,
    [hotel, bookingId, cents],
  );
}

async function pass(bookingId: string): Promise<Pass> {
  return asUser(ADMIN, async (c) => (await c.query("select public.booking_pass_status($1) as p", [bookingId])).rows[0].p);
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "pass-admin@demo.local");
  await createUser(RECEP, "pass-recep@demo.local");
  await createUser(ADMIN_OTRO, "pass-otro@demo.local");
  hotel = await createHotel(client, "pass-a", "Hotel Pase");
  otro = await createHotel(client, "pass-b", "Hotel Pase B");
  await client.query("update public.hotels set published = true where id = $1", [hotel]);
  await addMember(client, hotel, ADMIN, "hotel_admin");
  await addMember(client, hotel, RECEP, "reception");
  await addMember(client, otro, ADMIN_OTRO, "hotel_admin");
  const cat = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, base_price_cents) values ($1, 'Doble', 'doble', 50000) returning id`,
    [hotel],
  );
  roomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '1') returning id`,
      [hotel, cat.rows[0].id],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  // payments es inmutable y referencia a bookings: la DB de pruebas es efímera,
  // así que reservas, habitaciones, usuarios y auditoría quedan.
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotel, otro]]);
  await client.end();
});

describe("pase de check-in condicionado (0109, D-186)", () => {
  it("pendiente no tiene pase aunque esté pagada", async () => {
    const b = await booking("pending", 30000);
    await pay(b.id, 30000);
    expect(await pass(b.id)).toMatchObject({ ready: false, reason: "pending_confirmation" });
  });

  it("web confirmada: exige la seña guardada en la reserva", async () => {
    const b = await booking("confirmed", 30000);
    expect(await pass(b.id)).toMatchObject({ ready: false, reason: "payment_missing", deposit_cents: 30000 });
    await pay(b.id, 20000);
    expect((await pass(b.id)).ready).toBe(false);
    await pay(b.id, 10000);
    expect(await pass(b.id)).toMatchObject({ ready: true, reason: null, paid_cents: 30000 });
  });

  it("manual sin seña guardada: alcanza con algún pago (provisorio)", async () => {
    const b = await booking("confirmed", null);
    expect((await pass(b.id)).ready).toBe(false);
    await pay(b.id, 1000);
    expect((await pass(b.id)).ready).toBe(true);
  });

  it("cancelada o vencida: el pase no vale", async () => {
    for (const status of ["cancelled", "expired", "no_show"]) {
      const b = await booking(status, null);
      await pay(b.id, 100000);
      expect(await pass(b.id)).toMatchObject({ ready: false, reason: "closed" });
    }
  });

  it("«paga en el hotel» por reserva: solo encargado, con motivo y auditado", async () => {
    const b = await booking("confirmed", 30000);
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.set_booking_pay_at_hotel($1, true, 'Cliente habitual')", [b.id])),
      ),
    ).toBe("42501");
    expect(
      await expectSqlError(() =>
        asUser(ADMIN, (c) => c.query("select public.set_booking_pay_at_hotel($1, true, '  ')", [b.id])),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUser(ADMIN_OTRO, (c) => c.query("select public.set_booking_pay_at_hotel($1, true, 'Motivo')", [b.id])),
      ),
    ).toBe("42501");

    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_booking_pay_at_hotel($1, true, 'Cliente habitual')", [b.id]),
    );
    expect(await pass(b.id)).toMatchObject({ ready: true, pay_at_hotel: true });
    const { rows } = await client.query(
      `select action, detail->>'reason' as reason from public.audit_log where entity = 'booking' and entity_id = $1`,
      [b.id],
    );
    expect(rows).toEqual([{ action: "pay_at_hotel_on", reason: "Cliente habitual" }]);
  });

  it("«paga en el hotel» del hotel: habilita las confirmadas sin pago, no las pendientes", async () => {
    const confirmada = await booking("confirmed", 30000);
    const pendiente = await booking("pending", 30000);
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.set_hotel_pay_at_hotel($1, true)", [hotel])),
      ),
    ).toBe("42501");
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_hotel_pay_at_hotel($1, true)", [hotel]));
    expect(await pass(confirmada.id)).toMatchObject({ ready: true, hotel_pay_at_hotel: true });
    expect((await pass(pendiente.id)).ready).toBe(false);
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_hotel_pay_at_hotel($1, false)", [hotel]));
    expect((await pass(confirmada.id)).ready).toBe(false);
  });

  it("el pase público lo informa por token, y el panel solo a su hotel", async () => {
    const b = await booking("confirmed", 30000);
    const info = await asAnon(async (c) => (await c.query("select public.web_checkin_info($1) as i", [b.checkin_token])).rows[0].i);
    expect(info.pass).toMatchObject({ ready: false, reason: "payment_missing" });
    expect(info.booking.deposit_cents).toBe(30000);
    await pay(b.id, 30000);
    const after = await asAnon(async (c) => (await c.query("select public.web_checkin_info($1) as i", [b.checkin_token])).rows[0].i);
    expect(after.pass.ready).toBe(true);

    expect(
      await expectSqlError(() =>
        asUser(ADMIN_OTRO, (c) => c.query("select public.booking_pass_status($1)", [b.id])),
      ),
    ).toBe("42501");
    expect(
      await expectSqlError(() => asAnon((c) => c.query("select public._booking_pass_status($1)", [b.id]))),
    ).toBe("42501");
    void roomId;
  });

  it("el envío del pase queda auditado con su canal", async () => {
    const b = await booking("confirmed", null);
    await asUserCommitting(RECEP, (c) => c.query("select public.record_pass_delivery($1, 'email', true)", [b.id]));
    const { rows } = await client.query(
      `select detail from public.audit_log where action = 'pass_sent' and entity_id = $1`,
      [b.id],
    );
    expect(rows[0].detail).toEqual({ channel: "email", simulated: true });
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.record_pass_delivery($1, 'sms', true)", [b.id])),
      ),
    ).toBe("23514");
  });
});
