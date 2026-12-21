import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asServiceCommitting, expectSqlError, superuserClient } from "./helpers";
import { createHotel } from "./fixtures";

/**
 * Límite de intentos públicos (0154, propuesta): el contador atómico
 * corta por código y por IP dentro de la ventana, solo lo ejecuta
 * service_role, y limpia ventanas vencidas. Sin IP en claro: las
 * claves de IP de estas pruebas son hashes ficticios.
 */

let client: Client;
let hotelId: string;

// Ventana fija determinística (12:00 UTC, alineada a 900 s) vía p_now.
const NOW = "2026-12-21T12:00:00Z";

async function consume(opts: {
  codeKey: string;
  ipKey: string | null;
  codeLimit?: number;
  ipLimit?: number;
  windowSeconds?: number;
  kind?: string;
  now?: string;
}): Promise<boolean> {
  return asServiceCommitting(async (c) => {
    const { rows } = await c.query<{ consume_public_attempt: boolean }>(
      `select public.consume_public_attempt($1, $2, $3, $4, $5, $6, $7::timestamptz)
         as consume_public_attempt`,
      [
        opts.kind ?? "web_payment",
        opts.codeKey,
        opts.ipKey,
        opts.codeLimit ?? 5,
        opts.ipLimit ?? 20,
        opts.windowSeconds ?? 900,
        opts.now ?? NOW,
      ],
    );
    return rows[0].consume_public_attempt;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  hotelId = await createHotel(client, "attempt-limit-qa", "Hotel Intentos");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.public_attempt_counters where counter_key like $1", [
    `${hotelId}:%`,
  ]);
  await client.end();
});

describe("consume_public_attempt (0154)", () => {
  it("corta al superar el tope por código dentro de la ventana", async () => {
    const codeKey = `${hotelId}:CODE-LIMIT`;
    const ipKey = `${hotelId}:ipcode-limit`;
    expect(await consume({ codeKey, ipKey, codeLimit: 3, ipLimit: 100 })).toBe(true);
    expect(await consume({ codeKey, ipKey, codeLimit: 3, ipLimit: 100 })).toBe(true);
    expect(await consume({ codeKey, ipKey, codeLimit: 3, ipLimit: 100 })).toBe(true);
    expect(await consume({ codeKey, ipKey, codeLimit: 3, ipLimit: 100 })).toBe(false);
  });

  it("corta por IP aunque el código sea otro (tope independiente)", async () => {
    const ipKey = `${hotelId}:ip-shared`;
    expect(
      await consume({ codeKey: `${hotelId}:IP-A`, ipKey, codeLimit: 100, ipLimit: 2 }),
    ).toBe(true);
    expect(
      await consume({ codeKey: `${hotelId}:IP-B`, ipKey, codeLimit: 100, ipLimit: 2 }),
    ).toBe(true);
    expect(
      await consume({ codeKey: `${hotelId}:IP-C`, ipKey, codeLimit: 100, ipLimit: 2 }),
    ).toBe(false);
    // La IP bloqueada no tocó el código: ni incrementó ni creó su fila.
    const { rows } = await client.query<{ n: string }>(
      `select count(*)::text as n from public.public_attempt_counters
        where counter_kind = 'booking_code' and counter_key = $1`,
      [`${hotelId}:IP-C`],
    );
    expect(rows[0].n).toBe("0");
  });

  it("con topes corridos en paralelo, exactamente `límite` pasan (atomicidad)", async () => {
    const codeKey = `${hotelId}:RACE`;
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        consume({ codeKey, ipKey: `${hotelId}:ip-race`, codeLimit: 3, ipLimit: 100 }),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(3);
  });

  it("la ventana siguiente resetea el contador", async () => {
    const codeKey = `${hotelId}:WINRESET`;
    const ipKey = `${hotelId}:ip-winreset`;
    const args = { codeKey, ipKey, codeLimit: 1, ipLimit: 100 };
    expect(await consume({ ...args, now: NOW })).toBe(true);
    expect(await consume({ ...args, now: NOW })).toBe(false);
    // 15 minutos después (ventana 900 s): de nuevo dentro del tope.
    expect(await consume({ ...args, now: "2026-12-21T12:15:00Z" })).toBe(true);
    // Y la limpieza oportunista borró la ventana anterior de ambas claves.
    const { rows } = await client.query<{ n: string }>(
      `select count(*)::text as n from public.public_attempt_counters
        where counter_key in ($1, $2) and window_start < $3::timestamptz`,
      [codeKey, ipKey, "2026-12-21T12:15:00Z"],
    );
    expect(rows[0].n).toBe("0");
  });

  it("sin clave de IP solo corta por código", async () => {
    const codeKey = `${hotelId}:NOIP`;
    expect(await consume({ codeKey, ipKey: null, codeLimit: 1, ipLimit: 100 })).toBe(true);
    expect(await consume({ codeKey, ipKey: null, codeLimit: 1, ipLimit: 100 })).toBe(false);
  });

  it("un tipo de control no soportado y los rangos inválidos se rechazan", async () => {
    expect(
      await expectSqlError(() =>
        consume({ codeKey: `${hotelId}:BAD`, ipKey: null, kind: "otra_cosa" }),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        consume({ codeKey: `${hotelId}:BADRANGE`, ipKey: null, codeLimit: 0 }),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        consume({ codeKey: `${hotelId}:BADRANGE2`, ipKey: null, windowSeconds: 30 }),
      ),
    ).toBe("23514");
  });

  it("solo service_role puede ejecutar: anon no, y los grants lo confirman", async () => {
    const { rows } = await client.query<{
      svc_consume: boolean;
      anon_consume: boolean;
      auth_consume: boolean;
      svc_prune: boolean;
      anon_prune: boolean;
    }>(
      `select
         has_function_privilege('service_role',
           'public.consume_public_attempt(text,text,text,integer,integer,integer,timestamptz)',
           'EXECUTE') as svc_consume,
         has_function_privilege('anon',
           'public.consume_public_attempt(text,text,text,integer,integer,integer,timestamptz)',
           'EXECUTE') as anon_consume,
         has_function_privilege('authenticated',
           'public.consume_public_attempt(text,text,text,integer,integer,integer,timestamptz)',
           'EXECUTE') as auth_consume,
         has_function_privilege('service_role',
           'public.prune_public_attempt_counters(interval)', 'EXECUTE') as svc_prune,
         has_function_privilege('anon',
           'public.prune_public_attempt_counters(interval)', 'EXECUTE') as anon_prune`,
    );
    expect(rows[0].svc_consume).toBe(true);
    expect(rows[0].anon_consume).toBe(false);
    expect(rows[0].auth_consume).toBe(false);
    expect(rows[0].svc_prune).toBe(true);
    expect(rows[0].anon_prune).toBe(false);

    // Tabla: nadie tiene permiso directo (ni service_role): las únicas
    // puertas son las RPC security definer de arriba.
    const { rows: tRows } = await client.query<{
      svc: boolean;
      anon: boolean;
      auth: boolean;
    }>(
      `select
         (has_table_privilege('service_role', 'public.public_attempt_counters', 'SELECT')
          or has_table_privilege('service_role', 'public.public_attempt_counters', 'INSERT')
          or has_table_privilege('service_role', 'public.public_attempt_counters', 'UPDATE')
          or has_table_privilege('service_role', 'public.public_attempt_counters', 'DELETE')) as svc,
         (has_table_privilege('anon', 'public.public_attempt_counters', 'SELECT')
          or has_table_privilege('anon', 'public.public_attempt_counters', 'INSERT')
          or has_table_privilege('anon', 'public.public_attempt_counters', 'UPDATE')
          or has_table_privilege('anon', 'public.public_attempt_counters', 'DELETE')) as anon,
         (has_table_privilege('authenticated', 'public.public_attempt_counters', 'SELECT')
          or has_table_privilege('authenticated', 'public.public_attempt_counters', 'INSERT')
          or has_table_privilege('authenticated', 'public.public_attempt_counters', 'UPDATE')
          or has_table_privilege('authenticated', 'public.public_attempt_counters', 'DELETE')) as auth`,
    );
    expect(tRows[0].svc).toBe(false);
    expect(tRows[0].anon).toBe(false);
    expect(tRows[0].auth).toBe(false);

    const err = await expectSqlError(() =>
      asAnon(async (c) => {
        await c.query(
          `select public.consume_public_attempt('web_payment', $1, null, 5, 20, 900, $2::timestamptz)`,
          [`${hotelId}:ANON`, NOW],
        );
      }),
    );
    expect(err).toBe("42501");
  });

  it("el consume borra las ventanas anteriores de las mismas claves", async () => {
    const codeKey = `${hotelId}:SWEEP`;
    const ipKey = `${hotelId}:ip-sweep`;
    await client.query(
      `insert into public.public_attempt_counters
         (check_kind, counter_kind, counter_key, window_start, attempts)
       values
         ('web_payment', 'booking_code', $1, $3::timestamptz - interval '15 minutes', 9),
         ('web_payment', 'ip', $2, $3::timestamptz - interval '15 minutes', 9)`,
      [codeKey, ipKey, NOW],
    );
    expect(await consume({ codeKey, ipKey })).toBe(true);
    const { rows } = await client.query<{ n: string }>(
      `select count(*)::text as n from public.public_attempt_counters
        where counter_key in ($1, $2) and window_start < $3::timestamptz`,
      [codeKey, ipKey, NOW],
    );
    expect(rows[0].n).toBe("0");
  });

  it("prune borra lo vencido y conserva lo reciente", async () => {
    const oldKey = `${hotelId}:OLD`;
    const newKey = `${hotelId}:NEW`;
    await client.query(
      `insert into public.public_attempt_counters
         (check_kind, counter_kind, counter_key, window_start, attempts)
       values
         ('web_payment', 'booking_code', $1, now() - interval '3 days', 7),
         ('web_payment', 'booking_code', $2, now(), 1)`,
      [oldKey, newKey],
    );
    const { rows } = await client.query<{ prune_public_attempt_counters: number }>(
      `select public.prune_public_attempt_counters(interval '2 days')
         as prune_public_attempt_counters`,
    );
    expect(rows[0].prune_public_attempt_counters).toBeGreaterThanOrEqual(1);
    const { rows: left } = await client.query<{ counter_key: string }>(
      `select counter_key from public.public_attempt_counters
        where counter_key in ($1, $2) order by counter_key`,
      [oldKey, newKey],
    );
    expect(left.map((r) => r.counter_key)).toEqual([newKey]);
  });
});
