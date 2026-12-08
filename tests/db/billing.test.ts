import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;

const USER_ADMIN = "33333333-5555-4555-8555-333333333333";
const USER_RECEPTION = "44444444-5555-4555-8555-444444444444";

beforeAll(async () => {
  client = await superuserClient();

  for (const [id, email] of [
    [USER_ADMIN, "billadmin@demo.local"],
    [USER_RECEPTION, "billrec@demo.local"],
  ] as const) {
    await client.query(
      `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
      [id, email],
    );
    await client.query(
      `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario Billing', false) on conflict (id) do nothing`,
      [id],
    );
  }

  hotel = await createHotel(client, "billing-h", "Hotel Billing");
  await addMember(client, hotel, USER_ADMIN, "hotel_admin");
  await addMember(client, hotel, USER_RECEPTION, "reception");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotel]);
  await client.query("delete from public.roles where hotel_id = $1", [hotel]);
  for (const id of [USER_ADMIN, USER_RECEPTION]) {
    await client.query("delete from public.profiles where id = $1", [id]);
    await client.query("delete from auth.users where id = $1", [id]);
  }
  await client.end();
});

describe("facturación del hotel", () => {
  it("el admin guarda la tarifa mensual en centavos", async () => {
    await asUserCommitting(USER_ADMIN, (c) =>
      c.query(`select public.set_hotel_billing($1::uuid, 123456::bigint)`, [hotel]),
    );

    const { rows } = await client.query<{
      settings: { monthly_fee_cents: number | null };
    }>(`select settings from public.hotels where id = $1`, [hotel]);
    expect(rows[0].settings.monthly_fee_cents).toBe(123456);
  });

  it("puede dejar la tarifa sin definir", async () => {
    await asUserCommitting(USER_ADMIN, (c) =>
      c.query(`select public.set_hotel_billing($1::uuid, null::bigint)`, [hotel]),
    );

    const { rows } = await client.query<{
      settings: { monthly_fee_cents: number | null };
    }>(`select settings from public.hotels where id = $1`, [hotel]);
    expect(rows[0].settings.monthly_fee_cents).toBeNull();
  });

  it("rechaza una tarifa negativa", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(USER_ADMIN, (c) =>
        c.query(`select public.set_hotel_billing($1::uuid, -1::bigint)`, [hotel]),
      ),
    );
    expect(code).toBe("23514");
  });

  it("la recepción no puede configurar la tarifa", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(USER_RECEPTION, (c) =>
        c.query(`select public.set_hotel_billing($1::uuid, 1000::bigint)`, [hotel]),
      ),
    );
    expect(code).toBe("42501");
  });
});
