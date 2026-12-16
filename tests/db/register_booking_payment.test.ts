import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Registrar pagos al tomar la reserva y después (0141, M12). La RPC
 * `register_booking_payment` valida en la base: permiso payments.create,
 * importe > 0 y no mayor al saldo pendiente, método y tipo, y no cambia el
 * estado de la reserva. Auditoría sin datos personales.
 */

let client: Client;
let hotelA: string;
let hotelB: string;

const ADMIN = "81000040-0040-4800-8100-000000000040";
const CONTENT = "81000042-0042-4800-8100-000000000042";
const OTHER = "81000043-0043-4800-8100-000000000043";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

async function makeBooking(
  hotelId: string,
  code: string,
  totalCents: number,
  status = "confirmed",
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents, status)
     values ($1, $2, '2027-01-01', '2027-01-03', $3, $4) returning id`,
    [hotelId, code, totalCents, status],
  );
  return rows[0].id;
}

async function pay(user: string, bookingId: string, amountCents: number, method = "cash"): Promise<number> {
  return asUserCommitting(user, async (c) => {
    const { rows } = await c.query<{ balance: number }>(
      "select public.register_booking_payment($1, $2, $3) as balance",
      [bookingId, amountCents, method],
    );
    return rows[0].balance;
  });
}

async function paymentTypeOf(bookingId: string): Promise<string> {
  const { rows } = await client.query<{ type: string }>(
    "select type from public.payments where booking_id = $1 order by created_at desc limit 1",
    [bookingId],
  );
  return rows[0].type;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "pay-admin@demo.local");
  await createUser(CONTENT, "pay-content@demo.local");
  await createUser(OTHER, "pay-other@demo.local");
  hotelA = await createHotel(client, "pay-hotel", "Hotel Pagos");
  hotelB = await createHotel(client, "pay-otro", "Hotel Pagos Otro");
  await addMember(client, hotelA, ADMIN, "hotel_admin");
  await addMember(client, hotelA, CONTENT, "content");
  await addMember(client, hotelB, OTHER, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  // payments es inmutable (sin DELETE) y bookings queda referenciado por los
  // pagos: la base de pruebas es efímera y se descarta (mismo criterio que
  // pos_charges/checkin_pass). Solo se limpia lo borrable.
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, CONTENT, OTHER]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, CONTENT, OTHER]]);
  await client.end();
});

describe("register_booking_payment (0141)", () => {
  it("registra un pago sin check-in como deposit, no cambia el estado y devuelve el saldo restante", async () => {
    const bookingId = await makeBooking(hotelA, "QA-PAY-OK", 10000);

    const balance = await pay(ADMIN, bookingId, 4000);

    expect(balance).toBe(6000);
    const { rows: payments } = await client.query<{ amount_cents: number; method: string; type: string; created_by: string }>(
      "select amount_cents, method, type, created_by from public.payments where booking_id = $1",
      [bookingId],
    );
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ amount_cents: 4000, method: "cash", type: "deposit", created_by: ADMIN });

    const { rows: booking } = await client.query<{ status: string }>(
      "select status from public.bookings where id = $1",
      [bookingId],
    );
    expect(booking[0].status).toBe("confirmed");
  });

  it("calcula el tipo en la base: deposit sin check-in, full al cubrir el saldo, partial ya con check-in (y la finalizada con saldo cobra)", async () => {
    // Sin check-in y pago menor al saldo → deposit.
    const dep = await makeBooking(hotelA, "QA-PAY-DEP", 10000);
    await pay(ADMIN, dep, 3000, "transfer");
    expect(await paymentTypeOf(dep)).toBe("deposit");

    // Cubre exactamente el saldo → full (aunque todavía no hubo check-in).
    const full = await makeBooking(hotelA, "QA-PAY-FULL", 10000);
    await pay(ADMIN, full, 10000);
    expect(await paymentTypeOf(full)).toBe("full");

    // Ya con check-in y pago menor al saldo → partial.
    const inHouse = await makeBooking(hotelA, "QA-PAY-IN", 10000, "checked_in");
    await pay(ADMIN, inHouse, 3000);
    expect(await paymentTypeOf(inHouse)).toBe("partial");

    // Finalizada (checked_out) con saldo: puede cobrarse; parcial → partial.
    const done = await makeBooking(hotelA, "QA-PAY-OUT", 10000, "checked_out");
    expect(await pay(ADMIN, done, 3000)).toBe(7000);
    expect(await paymentTypeOf(done)).toBe("partial");

    // Finalizada que cubre el saldo exacto → full.
    const doneFull = await makeBooking(hotelA, "QA-PAY-OUTFULL", 10000, "checked_out");
    await pay(ADMIN, doneFull, 10000);
    expect(await paymentTypeOf(doneFull)).toBe("full");
  });

  it("rechaza una reserva cancelada, vencida o con no-show", async () => {
    for (const status of ["cancelled", "expired", "no_show"]) {
      const bookingId = await makeBooking(hotelA, `QA-PAY-${status.toUpperCase()}`, 10000, status);

      expect(await expectSqlError(() => pay(ADMIN, bookingId, 4000))).toBe("23514");

      const { rows } = await client.query<{ n: number }>(
        "select count(*)::int as n from public.payments where booking_id = $1",
        [bookingId],
      );
      expect(rows[0].n).toBe(0);
    }
  });

  it("usa la moneda del hotel (no el default fijo ARS)", async () => {
    await client.query(`update public.hotels set currency = 'USD' where id = $1`, [hotelB]);
    const bookingId = await makeBooking(hotelB, "QA-PAY-USD", 10000);
    await pay(OTHER, bookingId, 3000);

    const { rows } = await client.query<{ currency: string }>(
      "select currency from public.payments where booking_id = $1",
      [bookingId],
    );
    expect(rows[0].currency).toBe("USD");
  });

  it("rechaza importes inválidos: mayor al saldo, 0 y negativo", async () => {
    const bookingId = await makeBooking(hotelA, "QA-PAY-OVER", 10000);

    expect(await expectSqlError(() => pay(ADMIN, bookingId, 20000))).toBe("23514");
    expect(await expectSqlError(() => pay(ADMIN, bookingId, 0))).toBe("23514");
    expect(await expectSqlError(() => pay(ADMIN, bookingId, -100))).toBe("23514");
    expect(await expectSqlError(() => pay(ADMIN, bookingId, 4000, "crypto"))).toBe("23514");

    const { rows } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.payments where booking_id = $1",
      [bookingId],
    );
    expect(rows[0].n).toBe(0);
  });

  it("rechaza de otro hotel y sin permiso payments.create", async () => {
    const bookingA = await makeBooking(hotelA, "QA-PAY-ISOL", 10000);
    const bookingB = await makeBooking(hotelB, "QA-PAY-B", 10000);

    // Admin de A no puede pagar la reserva de B (otro hotel).
    expect(await expectSqlError(() => pay(ADMIN, bookingB, 4000))).toBe("42501");
    // Otro admin (de B) no puede pagar la reserva de A.
    expect(await expectSqlError(() => pay(OTHER, bookingA, 4000))).toBe("42501");
    // Rol content (sin payments.create) no puede pagar en su propio hotel.
    expect(await expectSqlError(() => pay(CONTENT, bookingA, 4000))).toBe("42501");
    // Reserva inexistente.
    expect(
      await expectSqlError(() => pay(ADMIN, "81000099-0099-4800-8100-000000000099", 4000)),
    ).toBe("P0002");
  });

  it("audita el pago sin datos personales", async () => {
    const bookingId = await makeBooking(hotelA, "QA-PAY-AUDIT", 10000);
    await pay(ADMIN, bookingId, 5000);

    const { rows } = await client.query<{ detail_text: string }>(
      `select detail::text as detail_text from public.audit_log
       where hotel_id = $1 and entity = 'payment' and action = 'create'
       order by created_at desc limit 1`,
      [hotelA],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].detail_text).toContain("QA-PAY-AUDIT");
    expect(rows[0].detail_text).toContain('"amount_cents"');
    expect(rows[0].detail_text).toContain('"deposit"'); // tipo calculado por la base
    // Sin datos personales: no nombra huéspedes ni emails.
    expect(rows[0].detail_text).not.toMatch(/full_name|email|phone|guest/i);
  });
});
