import { createHash, randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asServiceCommitting, asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

// 0126 · «Conectar con Mercado Pago» (E.148, Fase 3). Valores ficticios.
let client: Client;
let hotelA: string;
let hotelB: string;

const ADMIN_A = "a1260000-0000-4000-8000-000000000001";
const ADMIN_B = "a1260000-0000-4000-8000-000000000002";
const RECEP_A = "a1260000-0000-4000-8000-000000000003";
const VERIFIER = "v".repeat(43);

const hash = (state: string) => createHash("sha256").update(state).digest("hex");
const newState = () => hash(randomBytes(16).toString("hex"));

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [id],
  );
}

function begin(userId: string, hotelId: string, stateHash: string, sandbox = true) {
  return asUserCommitting(userId, (c) =>
    c.query("select public.begin_mp_connect($1::uuid, $2, $3, $4)", [hotelId, stateHash, VERIFIER, sandbox]),
  );
}

function consume(userId: string, stateHash: string) {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ hotel_id: string; sandbox: boolean; code_verifier: string }>(
      "select * from public.consume_mp_oauth_state($1)",
      [stateHash],
    );
    return r.rows[0];
  });
}

function complete(stateHash: string, access = "TEST-acceso-ficticio", refresh = "TG-refresco-ficticio") {
  return asServiceCommitting((c) =>
    c.query("select public.complete_mp_connect($1, $2, $3, $4, $5) as hotel_id", [
      stateHash,
      access,
      refresh,
      "3916313395",
      15_552_000,
    ]),
  );
}

async function status(userId: string, hotelId: string) {
  return asUser(userId, async (c) => {
    const r = await c.query("select * from public.payment_account_status($1::uuid)", [hotelId]);
    return r.rows[0] as Record<string, unknown>;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN_A, "mpoauth-a@demo.local");
  await createUser(ADMIN_B, "mpoauth-b@demo.local");
  await createUser(RECEP_A, "mpoauth-recep@demo.local");
  hotelA = await createHotel(client, "mpoauth-a", "Hotel OAuth A");
  hotelB = await createHotel(client, "mpoauth-b", "Hotel OAuth B");
  await addMember(client, hotelA, ADMIN_A, "hotel_admin");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  for (const h of [hotelA, hotelB]) {
    await client.query("select public.delete_payment_account($1::uuid)", [h]).catch(() => undefined);
    await client.query("delete from public.mp_oauth_states where hotel_id = $1", [h]);
    await client.query("delete from public.memberships where hotel_id = $1", [h]);
    await client.query("delete from public.roles where hotel_id = $1", [h]);
  }
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN_A, ADMIN_B, RECEP_A]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN_A, ADMIN_B, RECEP_A]]);
  await client.end();
});

describe("Conectar con Mercado Pago (0126)", () => {
  it("conecta de punta a punta: tokens en Vault, estado sin valores y auditoría", async () => {
    const s = newState();
    await begin(ADMIN_A, hotelA, s);
    const consumed = await consume(ADMIN_A, s);
    expect(consumed).toEqual({ hotel_id: hotelA, sandbox: true, code_verifier: VERIFIER });

    const r = await complete(s);
    expect(r.rows[0].hotel_id).toBe(hotelA);

    expect(await status(ADMIN_A, hotelA)).toMatchObject({
      has_token: true,
      sandbox: true,
      enabled: true,
      connection: "oauth",
      mp_user_id: "3916313395",
      reconnect_reason: null,
    });

    // El servidor lee el token; el refresh queda en Vault.
    const secrets = await client.query("select access_token from public.payment_account_secrets($1::uuid)", [hotelA]);
    expect(secrets.rows[0].access_token).toBe("TEST-acceso-ficticio");

    // El verifier se borra al usarse.
    const st = await client.query("select code_verifier, completed_at from public.mp_oauth_states where state_hash = $1", [s]);
    expect(st.rows[0].code_verifier).toBeNull();
    expect(st.rows[0].completed_at).not.toBeNull();

    const audit = await client.query(
      "select actor_user_id, detail::text as d from public.audit_log where hotel_id = $1 and action = 'mp_connect'",
      [hotelA],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].actor_user_id).toBe(ADMIN_A);
    expect(audit.rows[0].d).not.toContain("TEST-acceso");
    expect(audit.rows[0].d).not.toContain("TG-refresco");
  });

  it("el state es de un solo uso", async () => {
    const s = newState();
    await begin(ADMIN_A, hotelA, s);
    await consume(ADMIN_A, s);
    expect(await expectSqlError(() => consume(ADMIN_A, s))).toBe("23514");
  });

  it("un state vencido no sirve", async () => {
    const s = newState();
    await begin(ADMIN_A, hotelA, s);
    await client.query("update public.mp_oauth_states set expires_at = now() - interval '1 second' where state_hash = $1", [s]);
    expect(await expectSqlError(() => consume(ADMIN_A, s))).toBe("23514");
  });

  it("otro usuario (de otro hotel) no puede usar el state", async () => {
    const s = newState();
    await begin(ADMIN_A, hotelA, s);
    expect(await expectSqlError(() => consume(ADMIN_B, s))).toBe("23514");
  });

  it("sin settings.manage no se puede empezar, ni conectar en otro hotel", async () => {
    expect(await expectSqlError(() => begin(RECEP_A, hotelA, newState()))).toBe("42501");
    expect(await expectSqlError(() => begin(ADMIN_A, hotelB, newState()))).toBe("42501");
    expect(await expectSqlError(() => begin("00000000-0000-4000-8000-000000000000", hotelA, newState()))).toBe("42501");
  });

  it("el modo real no está habilitado todavía", async () => {
    expect(await expectSqlError(() => begin(ADMIN_A, hotelA, newState(), false))).toBe("23514");
  });

  it("complete exige un state consumido y un token del modo pedido", async () => {
    const notConsumed = newState();
    await begin(ADMIN_A, hotelA, notConsumed);
    expect(await expectSqlError(() => complete(notConsumed))).toBe("23514");

    const s = newState();
    await begin(ADMIN_A, hotelA, s);
    await consume(ADMIN_A, s);
    // Modo prueba con credenciales de producción: se rechaza (Fase 2a).
    expect(await expectSqlError(() => complete(s, "APP_USR-ficticio"))).toBe("23514");
    // No se completa dos veces.
    await complete(s);
    expect(await expectSqlError(() => complete(s))).toBe("23514");
  });

  it("anon y authenticated no tocan los intentos ni las funciones del servidor", async () => {
    expect(await expectSqlError(() => asUser(ADMIN_A, (c) => c.query("select * from public.mp_oauth_states")))).toBe("42501");
    expect(await expectSqlError(() => asAnon((c) => c.query("select * from public.mp_oauth_states")))).toBe("42501");
    for (const sql of [
      "select public.complete_mp_connect('x', 'TEST-a', 'b', '1', 1)",
      "select public.mp_oauth_refresh_token($1::uuid)",
      "select public.store_mp_refreshed_tokens($1::uuid, 'TEST-a', 'b', 1)",
      "select public.mark_mp_reconnect($1::uuid, 'x')",
    ]) {
      const params = sql.includes("$1") ? [hotelA] : [];
      expect(await expectSqlError(() => asUser(ADMIN_A, (c) => c.query(sql, params)))).toBe("42501");
    }
    expect(
      await expectSqlError(() => asAnon((c) => c.query("select public.begin_mp_connect($1::uuid, $2, $3, true)", [hotelA, newState(), VERIFIER]))),
    ).toBe("42501");
  });

  it("renovación: guarda el par nuevo, rechaza otro modo y marca «Reconectar»", async () => {
    await asServiceCommitting((c) =>
      c.query("select public.store_mp_refreshed_tokens($1::uuid, 'TEST-nuevo', 'TG-nuevo', 100)", [hotelA]),
    );
    const refresh = await client.query("select public.mp_oauth_refresh_token($1::uuid) as t", [hotelA]);
    expect(refresh.rows[0].t).toBe("TG-nuevo");

    expect(
      await expectSqlError(() =>
        asServiceCommitting((c) =>
          c.query("select public.store_mp_refreshed_tokens($1::uuid, 'APP_USR-otro', 'TG-x', 100)", [hotelA]),
        ),
      ),
    ).toBe("23514");
    // El token guardado no cambió.
    const secrets = await client.query("select access_token from public.payment_account_secrets($1::uuid)", [hotelA]);
    expect(secrets.rows[0].access_token).toBe("TEST-nuevo");

    await asServiceCommitting((c) => c.query("select public.mark_mp_reconnect($1::uuid, 'Mercado Pago revocó el permiso')", [hotelA]));
    expect((await status(ADMIN_A, hotelA)).reconnect_reason).toBe("Mercado Pago revocó el permiso");
  });

  it("desconectar borra los tres secretos de Vault", async () => {
    const ids = await client.query(
      "select access_token_secret_id a, refresh_token_secret_id r from public.hotel_payment_accounts where hotel_id = $1",
      [hotelA],
    );
    await asUserCommitting(ADMIN_A, (c) => c.query("select public.delete_payment_account($1::uuid)", [hotelA]));
    const left = await client.query("select count(*)::int n from vault.secrets where id = any($1::uuid[])", [
      [ids.rows[0].a, ids.rows[0].r],
    ]);
    expect(left.rows[0].n).toBe(0);
    expect(await status(ADMIN_A, hotelA)).toMatchObject({ has_token: false, connection: null });
  });

  it("tope: 10 intentos por hotel por hora", async () => {
    await client.query("delete from public.mp_oauth_states where hotel_id = $1", [hotelB]);
    for (let i = 0; i < 10; i++) await begin(ADMIN_B, hotelB, newState());
    expect(await expectSqlError(() => begin(ADMIN_B, hotelB, newState()))).toBe("23514");
  });
});
