import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;

const ADMIN = "77777777-7777-4777-8777-777777777777";
const RECEP = "88888888-8888-4888-8888-888888888888";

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

type Status = {
  has_token: boolean;
  has_webhook_secret: boolean;
  sandbox: boolean;
  enabled: boolean;
};

function setAccount(userId: string, args: Record<string, unknown>) {
  return asUserCommitting(userId, (c) =>
    c.query("select public.set_payment_account($1, $2, $3, $4, $5)", [
      args.hotelId,
      args.token ?? null,
      args.webhook ?? null,
      args.sandbox ?? null,
      args.enabled ?? null,
    ]),
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "paysec-admin@demo.local");
  await createUser(RECEP, "paysec-recep@demo.local");
  hotelId = await createHotel(client, "paysec-hotel", "Hotel Secretos");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, RECEP],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [ADMIN, RECEP],
  ]);
  await client.end();
});

describe("secretos de cobro en Vault (0055)", () => {
  it("guarda token/clave en sandbox y el estado sale por RPC", async () => {
    await setAccount(ADMIN, {
      hotelId,
      token: "TEST-token-de-prueba",
      webhook: "clave-webhook-prueba",
      sandbox: true,
      enabled: true,
    });

    const status = await asUser(ADMIN, async (c) => {
      const r = await c.query<Status>(
        "select * from public.payment_account_status($1::uuid)",
        [hotelId],
      );
      return r.rows[0];
    });
    // 0126 suma los datos de la conexión OAuth (vacíos en una cuenta manual).
    expect(status).toMatchObject({
      connection: "manual",
      mp_user_id: null,
      has_token: true,
      has_webhook_secret: true,
      sandbox: true,
      enabled: true,
    });
  });

  it("un admin con settings.manage NO puede leer el token por columna", async () => {
    const code = await expectSqlError(() =>
      asUser(ADMIN, (c) =>
        c.query("select access_token from public.hotel_payment_accounts where hotel_id = $1", [
          hotelId,
        ]),
      ),
    );
    expect(code).toBe("42501");

    const hookCode = await expectSqlError(() =>
      asUser(ADMIN, (c) =>
        c.query("select webhook_secret from public.hotel_payment_accounts where hotel_id = $1", [
          hotelId,
        ]),
      ),
    );
    expect(hookCode).toBe("42501");
  });

  it("un usuario sin settings.manage no puede usar el RPC de estado", async () => {
    const code = await expectSqlError(() =>
      asUser(RECEP, (c) =>
        c.query("select * from public.payment_account_status($1::uuid)", [hotelId]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("payment_account_secrets no es ejecutable por authenticated", async () => {
    const code = await expectSqlError(() =>
      asUser(ADMIN, (c) =>
        c.query("select * from public.payment_account_secrets($1::uuid)", [hotelId]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("los valores viven cifrados: las columnas viejas quedan en blanco", async () => {
    const r = await client.query<{ access_token: string; webhook_secret: string | null }>(
      "select access_token, webhook_secret from public.hotel_payment_accounts where hotel_id = $1",
      [hotelId],
    );
    expect(r.rows[0].access_token).toBe("");
    expect(r.rows[0].webhook_secret).toBeNull();
  });

  it("service_role (superuser en tests) lee los valores descifrados", async () => {
    const r = await client.query<{ access_token: string; webhook_secret: string }>(
      "select * from public.payment_account_secrets($1::uuid)",
      [hotelId],
    );
    expect(r.rows[0].access_token).toBe("TEST-token-de-prueba");
    expect(r.rows[0].webhook_secret).toBe("clave-webhook-prueba");
  });

  it("sin clave nueva conserva token y clave anteriores", async () => {
    await setAccount(ADMIN, { hotelId, sandbox: true, enabled: false });

    const r = await client.query<{ access_token: string; webhook_secret: string }>(
      "select * from public.payment_account_secrets($1::uuid)",
      [hotelId],
    );
    expect(r.rows[0].access_token).toBe("TEST-token-de-prueba");
    expect(r.rows[0].webhook_secret).toBe("clave-webhook-prueba");
  });

  it("producción activa sin clave de webhook se rechaza", async () => {
    // Hotel nuevo sin clave cargada.
    const hotel2 = await createHotel(client, "paysec-hotel-2", "Hotel Sin Clave");
    await addMember(client, hotel2, ADMIN, "hotel_admin");

    const code = await expectSqlError(() =>
      setAccount(ADMIN, {
        hotelId: hotel2,
        token: "TEST-otro-token",
        sandbox: false,
        enabled: true,
      }),
    );
    expect(code).toBe("23514");

    // En sandbox sí se permite.
    await setAccount(ADMIN, {
      hotelId: hotel2,
      token: "TEST-otro-token",
      sandbox: true,
      enabled: true,
    });

    await client.query("delete from public.memberships where hotel_id = $1", [hotel2]);
    await client.query("delete from public.roles where hotel_id = $1", [hotel2]);
  });

  it("delete_payment_account elimina la cuenta y sus secretos", async () => {
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.delete_payment_account($1::uuid)", [hotelId]),
    );

    const status = await asUser(ADMIN, async (c) => {
      const r = await c.query<Status>(
        "select * from public.payment_account_status($1::uuid)",
        [hotelId],
      );
      return r.rows[0];
    });
    expect(status.has_token).toBe(false);

    const r = await client.query<{ access_token: string | null }>(
      "select access_token from public.payment_account_secrets($1::uuid)",
      [hotelId],
    );
    expect(r.rows[0].access_token).toBeNull();
  });
});
