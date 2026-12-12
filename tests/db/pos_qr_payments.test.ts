import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let pointId: string;
let productId: string;

const PLATFORM = "a1111111-1111-4111-8111-111111111111";
const ADMIN = "a2222222-2222-4222-8222-222222222222";
const CAFE = "a3333333-3333-4333-8333-333333333333";

async function createUser(id: string, email: string, platformAdmin = false) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', $2)
     on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
    [id, platformAdmin],
  );
}

async function sellQr(userId: string): Promise<string> {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ create_pos_sale: string }>(
      "select public.create_pos_sale($1::uuid, $2::uuid, $3::jsonb, 'paid', 'qr', null::uuid, null, false, null) as create_pos_sale",
      [hotelId, pointId, JSON.stringify([{ product_id: productId, quantity: 2 }])],
    );
    return r.rows[0].create_pos_sale;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "pos-qr-platform@demo.local", true);
  await createUser(ADMIN, "pos-qr-admin@demo.local");
  await createUser(CAFE, "pos-qr-cafe@demo.local");

  hotelId = await createHotel(client, "pos-qr-hotel", "Hotel QR");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, CAFE, "cafeteria");

  pointId = (
    await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Cafetería QR') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  productId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents)
       values ($1, $2, 'Café', 'Cafe QR', 10000) returning id`,
      [hotelId, pointId],
    )
  ).rows[0].id;

  await asUserCommitting(PLATFORM, (c) =>
    c.query(
      "select public.set_pos_payment_account($1::uuid, 'TEST-TOKEN-QR', 'whsec-qr', true, true)",
      [pointId],
    ),
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.pos_sale_items where hotel_id = $1", [hotelId]);
  await client.query("delete from public.pos_sales where hotel_id = $1", [hotelId]);
  await client.query("delete from public.pos_products where hotel_id = $1", [hotelId]);
  await client.query("delete from public.pos_payment_accounts where hotel_id = $1", [hotelId]);
  await client.query("delete from public.pos_points where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [PLATFORM, ADMIN, CAFE],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [PLATFORM, ADMIN, CAFE],
  ]);
  await client.end();
});

describe("cobro QR dinámico (0092)", () => {
  it("el estado reporta la cuenta del punto sin exponer valores", async () => {
    const status = await asUserCommitting(PLATFORM, async (c) => {
      const r = await c.query<{
        has_token: boolean;
        has_webhook_secret: boolean;
        sandbox: boolean;
        enabled: boolean;
      }>("select * from public.pos_payment_account_status($1::uuid)", [pointId]);
      return r.rows[0];
    });
    expect(status.has_token).toBe(true);
    expect(status.has_webhook_secret).toBe(true);
    expect(status.sandbox).toBe(true);
    expect(status.enabled).toBe(true);
  });

  it("sin settings.manage no se puede configurar la cuenta del punto", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(CAFE, (c) =>
        c.query("select public.set_pos_payment_account($1::uuid, 'TEST-X', null, true, true)", [
          pointId,
        ]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("la venta QR nace pending_payment y se adjunta la preferencia", async () => {
    const saleId = await sellQr(CAFE);
    const { rows } = await client.query<{ status: string; payment_method: string }>(
      "select status, payment_method from public.pos_sales where id = $1",
      [saleId],
    );
    expect(rows[0].status).toBe("pending_payment");
    expect(rows[0].payment_method).toBe("qr");

    await asUserCommitting(CAFE, (c) =>
      c.query("select public.attach_pos_sale_preference($1::uuid, 'pref-1', 'https://mp.example/init')", [
        saleId,
      ]),
    );
    const { rows: attached } = await client.query<{ mp_preference_id: string }>(
      "select mp_preference_id from public.pos_sales where id = $1",
      [saleId],
    );
    expect(attached[0].mp_preference_id).toBe("pref-1");
  });

  it("confirmar con monto distinto falla; con el exacto paga (idempotente, solo service)", async () => {
    const saleId = await sellQr(CAFE);

    const wrongCode = await expectSqlError(() =>
      client.query("select public.confirm_pos_qr_payment($1::uuid, 'pay-qr-1', 1)", [saleId]),
    );
    expect(wrongCode).toBe("23514");

    const permCode = await expectSqlError(() =>
      asUserCommitting(CAFE, (c) =>
        c.query("select public.confirm_pos_qr_payment($1::uuid, 'pay-qr-1', 20000)", [saleId]),
      ),
    );
    expect(permCode).toBe("42501");

    await client.query("select public.confirm_pos_qr_payment($1::uuid, 'pay-qr-1', 20000)", [
      saleId,
    ]);
    const { rows } = await client.query<{ status: string; mp_payment_id: string }>(
      "select status, mp_payment_id from public.pos_sales where id = $1",
      [saleId],
    );
    expect(rows[0].status).toBe("paid");
    expect(rows[0].mp_payment_id).toBe("pay-qr-1");

    // Doble notificación: sin error ni doble efecto.
    await client.query("select public.confirm_pos_qr_payment($1::uuid, 'pay-qr-1', 20000)", [
      saleId,
    ]);
    const { rows: again } = await client.query<{ status: string }>(
      "select status from public.pos_sales where id = $1",
      [saleId],
    );
    expect(again[0].status).toBe("paid");
  });

  it("una venta QR pendiente se puede anular", async () => {
    const saleId = await sellQr(CAFE);
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.void_pos_sale($1::uuid, 'El cliente no pagó')", [saleId]),
    );
    const { rows } = await client.query<{ status: string }>(
      "select status from public.pos_sales where id = $1",
      [saleId],
    );
    expect(rows[0].status).toBe("voided");
  });
});
