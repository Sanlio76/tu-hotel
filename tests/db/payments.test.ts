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
let bookingA: string;
let bookingB: string;

const USER_ADMIN_A = "11111111-aaaa-4aaa-8aaa-999999999999";
const USER_ADMIN_B = "22222222-bbbb-4bbb-8bbb-999999999999";
const USER_RECEP_A = "33333333-cccc-4ccc-8ccc-999999999999";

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

  await createUser(USER_ADMIN_A, "payments-a@demo.local");
  await createUser(USER_ADMIN_B, "payments-b@demo.local");
  await createUser(USER_RECEP_A, "payments-rec@demo.local");

  hotelA = await createHotel(client, "payments-a", "Hotel Pagos A");
  hotelB = await createHotel(client, "payments-b", "Hotel Pagos B");
  await addMember(client, hotelA, USER_ADMIN_A, "hotel_admin");
  await addMember(client, hotelB, USER_ADMIN_B, "hotel_admin");
  await addMember(client, hotelA, USER_RECEP_A, "reception");

  bookingA = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents)
       values ($1, 'P-1', '2027-01-01', '2027-01-03', 300000) returning id`,
      [hotelA],
    )
  ).rows[0].id;
  bookingB = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out, total_cents)
       values ($1, 'P-B', '2027-01-01', '2027-01-03', 100000) returning id`,
      [hotelB],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  // Los pagos son inmutables y las reservas quedan referenciadas por ellos:
  // en la base efímera se dejan (se descarta al terminar la corrida).
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_ADMIN_B, USER_RECEP_A],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_ADMIN_B, USER_RECEP_A],
  ]);
  await client.end();
});

function pay(userId: string, args: { hotelId: string; bookingId: string; amount: number }) {
  return asUserCommitting(userId, async (c) => {
    await c.query(
      `insert into public.payments (hotel_id, booking_id, amount_cents, method, type)
       values ($1, $2, $3, 'cash', 'deposit')`,
      [args.hotelId, args.bookingId, args.amount],
    );
  });
}

describe("pagos", () => {
  it("registra un pago y calcula el saldo", async () => {
    await pay(USER_ADMIN_A, { hotelId: hotelA, bookingId: bookingA, amount: 100000 });

    const balance = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ booking_balance: number }>(
        "select public.booking_balance($1::uuid)",
        [bookingA],
      );
      return Number(r.rows[0].booking_balance);
    });

    expect(balance).toBe(200000); // 300000 - 100000
  });

  it("booking_balance rechaza una reserva de otro hotel", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN_A, (c) =>
        c.query("select public.booking_balance($1::uuid)", [bookingB]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("un usuario no puede editar ni borrar pagos", async () => {
    const updateCode = await expectSqlError(() =>
      asUser(USER_ADMIN_A, async (c) => {
        await c.query(
          "update public.payments set amount_cents = 1 where hotel_id = $1",
          [hotelA],
        );
      }),
    );
    const deleteCode = await expectSqlError(() =>
      asUser(USER_ADMIN_A, async (c) => {
        await c.query("delete from public.payments where hotel_id = $1", [hotelA]);
      }),
    );

    expect(updateCode).toBe("42501");
    expect(deleteCode).toBe("42501");
  });

  it("ni el propietario de la tabla puede editar o borrar pagos", async () => {
    const updateCode = await expectSqlError(async () => {
      const owner = await superuserClient();
      try {
        await owner.query("update public.payments set amount_cents = 1");
      } finally {
        await owner.end();
      }
    });
    const deleteCode = await expectSqlError(async () => {
      const owner = await superuserClient();
      try {
        await owner.query("delete from public.payments");
      } finally {
        await owner.end();
      }
    });

    expect(updateCode).toBe("23001");
    expect(deleteCode).toBe("23001");
  });

  it("recepción puede crear pagos", async () => {
    await expect(
      pay(USER_RECEP_A, { hotelId: hotelA, bookingId: bookingA, amount: 50000 }),
    ).resolves.toBeUndefined();
  });

  it("el administrador A no ve los pagos del hotel B", async () => {
    await pay(USER_ADMIN_B, { hotelId: hotelB, bookingId: bookingB, amount: 20000 });

    const count = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*) from public.payments where hotel_id = $1",
        [hotelB],
      );
      return Number(r.rows[0].count);
    });
    expect(count).toBe(0);
  });

  it("un pago no puede ser de otro hotel", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN_A, async (c) => {
        await c.query(
          `insert into public.payments (hotel_id, booking_id, amount_cents, method, type)
           values ($1, $2, 1000, 'cash', 'deposit')`,
          [hotelA, bookingB],
        );
      }),
    );
    expect(code).toBe("23503");
  });
});
