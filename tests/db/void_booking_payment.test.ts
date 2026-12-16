import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Anular pagos por movimiento compensatorio (0142, M13). La RPC
 * `void_booking_payment` exige payments.authorize, motivo, una sola
 * anulación, no anular una anulación, y el mismo hotel. El insert directo de
 * una anulación (RLS) no se permite: solo la RPC la crea.
 */

let client: Client;
let hotelA: string;
let hotelB: string;

const ADMIN = "82000040-0040-4800-8200-000000000040";
const RECEP = "82000041-0041-4800-8200-000000000041";
const OTHER = "82000043-0043-4800-8200-000000000043";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

async function makeBooking(hotelId: string, code: string, totalCents: number): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents)
     values ($1, $2, '2027-02-01', '2027-02-03', $3) returning id`,
    [hotelId, code, totalCents],
  );
  return rows[0].id;
}

/** Inserta un pago original (bypass RLS, como superuser). */
async function makePayment(
  hotelId: string,
  bookingId: string,
  amountCents: number,
  method = "cash",
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type)
     values ($1, $2, $3, 'ARS', $4, 'deposit') returning id`,
    [hotelId, bookingId, amountCents, method],
  );
  return rows[0].id;
}

function voidPayment(user: string, paymentId: string, reason: string) {
  return asUserCommitting(user, (c) =>
    c.query("select public.void_booking_payment($1, $2)", [paymentId, reason]),
  );
}

async function expectErrorMessage(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Se esperaba un error de base de datos y no ocurrió.");
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "void-admin@demo.local");
  await createUser(RECEP, "void-recep@demo.local");
  await createUser(OTHER, "void-other@demo.local");
  hotelA = await createHotel(client, "void-hotel", "Hotel Anulación");
  hotelB = await createHotel(client, "void-otro", "Hotel Anulación Otro");
  await addMember(client, hotelA, ADMIN, "hotel_admin");
  await addMember(client, hotelA, RECEP, "reception");
  await addMember(client, hotelB, OTHER, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  // payments/bookings quedan (inmutables; la base efímera se descarta).
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER]]);
  await client.end();
});

describe("void_booking_payment (0142)", () => {
  it("el insert directo de una anulación (negativo o tipo reversal) está prohibido por RLS", async () => {
    const bookingId = await makeBooking(hotelA, "QA-VOID-RLS", 10000);

    // Importe negativo: la policy de insert exige amount_cents > 0.
    const negative = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query(
          `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type, reverses_payment_id)
           values ($1, $2, -1000, 'ARS', 'cash', 'reversal', null)`,
          [hotelA, bookingId],
        ),
      ),
    );
    expect(negative).toBe("42501");

    // Tipo reversal (aunque importe positivo): la policy exige type <> 'reversal'.
    const reversalType = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query(
          `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type, reverses_payment_id)
           values ($1, $2, 1000, 'ARS', 'cash', 'reversal', null)`,
          [hotelA, bookingId],
        ),
      ),
    );
    expect(reversalType).toBe("42501");
  });

  it("anula un pago: crea la reversal con importe opuesto, misma moneda/método, saldo neto y auditoría", async () => {
    const bookingId = await makeBooking(hotelA, "QA-VOID-OK", 10000);
    const paymentId = await makePayment(hotelA, bookingId, 4000, "transfer");

    await voidPayment(ADMIN, paymentId, "Error de tipeo");

    const { rows: payments } = await client.query<{
      type: string;
      amount_cents: number;
      method: string;
      currency: string;
      note: string | null;
      reverses_payment_id: string | null;
    }>(
      "select type, amount_cents, method, currency, note, reverses_payment_id from public.payments where booking_id = $1 order by created_at",
      [bookingId],
    );
    expect(payments).toHaveLength(2);
    const reversal = payments.find((p) => p.type === "reversal")!;
    expect(reversal).toMatchObject({
      amount_cents: -4000,
      method: "transfer",
      currency: "ARS",
      note: "Error de tipeo",
      reverses_payment_id: paymentId,
    });

    // Saldo neto: los pagos suman 0 (4000 - 4000), así que el saldo vuelve a total.
    const { rows: net } = await client.query<{ net: number }>(
      "select coalesce((select sum(amount_cents)::int from public.payments where booking_id = $1), 0) as net",
      [bookingId],
    );
    expect(net[0].net).toBe(0);

    // El saldo que ve la base vuelve al total: se puede cobrar todo de nuevo.
    const left = await asUserCommitting(RECEP, async (c) => {
      const { rows } = await c.query<{ left: number }>(
        "select public.register_booking_payment($1, 10000, 'cash') as left",
        [bookingId],
      );
      return rows[0].left;
    });
    expect(left).toBe(0);

    // Auditoría sin datos personales.
    const { rows: audit } = await client.query<{ detail_text: string }>(
      `select detail::text as detail_text from public.audit_log
       where hotel_id = $1 and entity = 'payment' and action = 'void'
       order by created_at desc limit 1`,
      [hotelA],
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].detail_text).toContain("Error de tipeo");
    expect(audit[0].detail_text).not.toMatch(/full_name|email|phone|guest/i);
  });

  it("rechaza por permiso, motivo, doble anulación, anulación de anulación y otro hotel", async () => {
    const bookingId = await makeBooking(hotelA, "QA-VOID-GUARD", 10000);
    const paymentId = await makePayment(hotelA, bookingId, 4000);

    // Recepción (sin payments.authorize) no puede.
    expect(await expectSqlError(() => voidPayment(RECEP, paymentId, "Motivo válido"))).toBe("42501");
    // Otro hotel.
    expect(await expectSqlError(() => voidPayment(OTHER, paymentId, "Motivo válido"))).toBe("42501");
    // Motivo vacío o corto.
    expect(await expectSqlError(() => voidPayment(ADMIN, paymentId, ""))).toBe("23514");
    expect(await expectSqlError(() => voidPayment(ADMIN, paymentId, "ab"))).toBe("23514");

    // Anulación válida.
    await voidPayment(ADMIN, paymentId, "Motivo válido");
    // Doble anulación: código y mensaje.
    expect(await expectSqlError(() => voidPayment(ADMIN, paymentId, "Otra vez"))).toBe("23514");
    expect(await expectErrorMessage(() => voidPayment(ADMIN, paymentId, "Otra vez"))).toContain(
      "ya fue anulado",
    );

    // Anular una anulación: localizo la fila reversal.
    const { rows: reversalRows } = await client.query<{ id: string }>(
      "select id from public.payments where booking_id = $1 and type = 'reversal'",
      [bookingId],
    );
    expect(await expectSqlError(() => voidPayment(ADMIN, reversalRows[0].id, "Motivo válido"))).toBe("23514");
    expect(await expectErrorMessage(() => voidPayment(ADMIN, reversalRows[0].id, "Motivo válido"))).toContain(
      "No se puede anular una anulación",
    );
  });

  it("el trigger rechaza una reversal incoherente (importe, moneda, método o reserva)", async () => {
    const bookingId = await makeBooking(hotelA, "QA-VOID-TRIG", 10000);
    const otherBooking = await makeBooking(hotelA, "QA-VOID-TRIG2", 10000);
    const paymentId = await makePayment(hotelA, bookingId, 4000);

    const insertBad = (values: unknown[]) =>
      client.query(
        `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type, note, reverses_payment_id)
         values ($1, $2, $3, $4, $5, 'reversal', 'm', $6)`,
        values,
      );

    // Importe distinto del opuesto.
    expect(await expectSqlError(() => insertBad([hotelA, bookingId, -3000, "ARS", "cash", paymentId]))).toBe("23514");
    // Moneda distinta.
    expect(await expectSqlError(() => insertBad([hotelA, bookingId, -4000, "USD", "cash", paymentId]))).toBe("23514");
    // Método distinto.
    expect(await expectSqlError(() => insertBad([hotelA, bookingId, -4000, "ARS", "credit", paymentId]))).toBe("23514");
    // Reserva distinta.
    expect(await expectSqlError(() => insertBad([hotelA, otherBooking, -4000, "ARS", "cash", paymentId]))).toBe("23514");
  });

  it("CHECK de tabla: una reversal coherente se inserta; negativo suelto y reversal sin referencia fallan", async () => {
    const bookingId = await makeBooking(hotelA, "QA-VOID-CHECK", 10000);
    const paymentId = await makePayment(hotelA, bookingId, 4000);

    // Reversal coherente directa (superuser, bypass RLS): se inserta bien.
    const { rows: rev } = await client.query<{ id: string }>(
      `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type, note, reverses_payment_id)
       values ($1, $2, -4000, 'ARS', 'cash', 'reversal', 'm', $3) returning id`,
      [hotelA, bookingId, paymentId],
    );
    expect(rev).toHaveLength(1);

    // Negativo sin referencia: viola el CHECK de amount_cents.
    expect(
      await expectSqlError(() =>
        client.query(
          `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type)
           values ($1, $2, -1000, 'ARS', 'cash', 'deposit')`,
          [hotelA, bookingId],
        ),
      ),
    ).toBe("23514");

    // Tipo reversal sin referencia: viola el CHECK de equivalencia.
    expect(
      await expectSqlError(() =>
        client.query(
          `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type)
           values ($1, $2, 1000, 'ARS', 'cash', 'reversal')`,
          [hotelA, bookingId],
        ),
      ),
    ).toBe("23514");
  });
});
