import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Check-out con comprobante atómico (0152): `check_out_booking` extendida con
 * p_invoice_number. La llamada con la firma anterior (uuid, p_balance_reason)
 * sigue funcionando por los defaults; saldo/motivo, permisos y auditoría se
 * comportan igual que en 0144.
 */

let client: Client;
let hotelA: string;
let hotelB: string;

const ADMIN = "89000040-0040-4800-8900-000000000040";
const CONTENT = "89000042-0042-4800-8900-000000000042";
const OTHER = "89000043-0043-4800-8900-000000000043";

async function createUser(id: string, email: string) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

async function makeCheckedIn(
  hotelId: string,
  code: string,
  totalCents: number,
  paidCents = 0,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents, status)
     values ($1, $2, '2027-03-01', '2027-03-03', $3, 'checked_in') returning id`,
    [hotelId, code, totalCents],
  );
  const bookingId = rows[0].id;
  if (paidCents > 0) {
    await client.query(
      `insert into public.payments (hotel_id, booking_id, amount_cents, currency, method, type)
       values ($1, $2, $3, 'ARS', 'cash', 'deposit')`,
      [hotelId, bookingId, paidCents],
    );
  }
  return bookingId;
}

async function checkout(
  user: string,
  bookingId: string,
  args: { reason?: string | null; invoice?: string | null },
) {
  return asUserCommitting(user, async (c) => {
    await c.query(
      "select public.check_out_booking($1, $2, $3)",
      [bookingId, args.reason ?? null, args.invoice ?? null],
    );
  });
}

async function checkoutLegacy(user: string, bookingId: string, reason?: string | null) {
  return asUserCommitting(user, async (c) => {
    await c.query("select public.check_out_booking($1, $2)", [bookingId, reason ?? null]);
  });
}

async function bookingRow(bookingId: string) {
  const { rows } = await client.query<{ status: string; invoice_number: string | null }>(
    "select status, invoice_number from public.bookings where id = $1",
    [bookingId],
  );
  return rows[0];
}

async function auditDetail(bookingId: string, action: string) {
  const { rows } = await client.query<{ detail: Record<string, unknown> }>(
    `select detail from public.audit_log where entity_id = $1 and action = $2
     order by created_at desc limit 1`,
    [bookingId, action],
  );
  return rows[0]?.detail;
}

async function asAnon<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = await superuserClient();
  try {
    await c.query("begin");
    await c.query("set local role anon");
    return await fn(c);
  } finally {
    await c.query("rollback").catch(() => undefined);
    await c.end();
  }
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "invoice-admin@demo.local");
  await createUser(CONTENT, "invoice-content@demo.local");
  await createUser(OTHER, "invoice-other@demo.local");
  hotelA = await createHotel(client, "checkout-invoice-a", "Hotel Factura A");
  hotelB = await createHotel(client, "checkout-invoice-b", "Hotel Factura B");
  await addMember(client, hotelA, ADMIN, "hotel_admin");
  await addMember(client, hotelA, CONTENT, "content");
  await addMember(client, hotelB, OTHER, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, CONTENT, OTHER],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, CONTENT, OTHER]]);
  await client.end();
});

describe("check_out_booking con comprobante (0152)", () => {
  it("sin saldo: guarda el comprobante en la misma transacción y lo audita sin datos personales", async () => {
    const bookingId = await makeCheckedIn(hotelA, "QA-INV-OK", 100000, 100000);

    await checkout(ADMIN, bookingId, { invoice: "B 0003-00001234" });

    expect(await bookingRow(bookingId)).toEqual({
      status: "checked_out",
      invoice_number: "B 0003-00001234",
    });
    const detail = await auditDetail(bookingId, "check_out");
    expect(detail).toMatchObject({ to: "checked_out", invoice_number: "B 0003-00001234" });
  });

  it("con saldo: sin motivo rechaza y no cambia nada; con motivo guarda comprobante y audita el saldo", async () => {
    const bookingId = await makeCheckedIn(hotelA, "QA-INV-SALDO", 100000, 40000);

    expect(
      await expectSqlError(() => checkout(ADMIN, bookingId, { invoice: "B 0003-00009999" })),
    ).toBe("23514");
    expect(await bookingRow(bookingId)).toEqual({ status: "checked_in", invoice_number: null });

    await checkout(ADMIN, bookingId, {
      reason: "paga por transferencia mañana",
      invoice: "B 0003-00009999",
    });
    expect(await bookingRow(bookingId)).toEqual({
      status: "checked_out",
      invoice_number: "B 0003-00009999",
    });
    expect(await auditDetail(bookingId, "check_out_with_balance")).toMatchObject({
      balance_cents: 60000,
      reason: "paga por transferencia mañana",
    });
  });

  it("comprobante de más de 40 caracteres: rechaza y el check-out tampoco ocurre (atómico)", async () => {
    const bookingId = await makeCheckedIn(hotelA, "QA-INV-LARGO", 100000, 100000);

    expect(
      await expectSqlError(() =>
        checkout(ADMIN, bookingId, { invoice: "B ".repeat(30) }),
      ),
    ).toBe("23514");
    expect(await bookingRow(bookingId)).toEqual({ status: "checked_in", invoice_number: null });
  });

  it("la llamada con la firma anterior (uuid, p_balance_reason) sigue funcionando", async () => {
    const bookingId = await makeCheckedIn(hotelA, "QA-INV-LEGACY", 50000, 50000);

    await checkoutLegacy(ADMIN, bookingId);

    expect(await bookingRow(bookingId)).toEqual({ status: "checked_out", invoice_number: null });
  });

  it("sin permiso, de otro hotel o como anon: denegado y sin cambios", async () => {
    const bookingId = await makeCheckedIn(hotelA, "QA-INV-PERM", 50000, 50000);

    expect(
      await expectSqlError(() => checkout(CONTENT, bookingId, { invoice: "B 0003-1" })),
    ).toBe("42501");
    expect(
      await expectSqlError(() => checkout(OTHER, bookingId, { invoice: "B 0003-1" })),
    ).toBe("42501");
    await expect(
      asAnon((c) => c.query("select public.check_out_booking($1, null, 'B 0003-1')", [bookingId])),
    ).rejects.toMatchObject({ code: "42501" });

    expect(await bookingRow(bookingId)).toEqual({ status: "checked_in", invoice_number: null });
  });
});
