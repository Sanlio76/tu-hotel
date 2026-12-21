import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { createHotel } from "./fixtures";

/**
 * Último administrador global (0153): el trigger impide degradar al último
 * global también vía superuser/service_role, y `admin_user_2fa_status` solo
 * responde a globales. Sin anon/PUBLIC en ninguna de las dos funciones.
 */

let client: Client;
let hotelId: string;

const G1 = "8d000040-0040-4800-8d00-000000000040";
const G2 = "8d000041-0041-4800-8d00-000000000041";
const PLAIN = "8d000042-0042-4800-8d00-000000000042";

async function createUser(id: string, email: string, globalAdmin: boolean) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Guard', $2)
     on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
    [id, globalAdmin],
  );
}

async function flagOf(userId: string): Promise<boolean> {
  const { rows } = await client.query<{ is_platform_admin: boolean }>(
    "select is_platform_admin from public.profiles where id = $1",
    [userId],
  );
  return rows[0].is_platform_admin;
}

beforeAll(async () => {
  client = await superuserClient();
  hotelId = await createHotel(client, "guard-global-qa", "Hotel Guard");
  await createUser(G1, "guard-g1@demo.local", true);
  await createUser(G2, "guard-g2@demo.local", true);
  await createUser(PLAIN, "guard-plain@demo.local", false);
});

afterAll(async () => {
  if (!client) return;
  // El último global no se puede borrar (guarda 0153): queda su fila en la
  // base efímera, que se descarta entera al terminar la suite.
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[G2, PLAIN]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[G2, PLAIN]]);
  await client.end();
});

describe("guard_last_platform_admin (0153)", () => {
  it("con dos globales degrada uno, con uno solo lo impide, y tocar otras columnas sí se puede (todo en una tx con rollback)", async () => {
    // Una sola transacción: el conteo del trigger ve estos cambios sin tocar
    // lo commiteado de otros archivos (la base de tests se comparte en paralelo).
    await client.query("begin");
    try {
      await client.query(
        "update public.profiles set is_platform_admin = false where is_platform_admin and id not in ($1, $2)",
        [G1, G2],
      );
      await client.query("update public.profiles set is_platform_admin = false where id = $1", [
        G2,
      ]);
      expect(await flagOf(G2)).toBe(false);

      await client.query("savepoint sp_last");
      const err = await expectSqlError(() =>
        client.query("update public.profiles set is_platform_admin = false where id = $1", [G1]),
      );
      expect(err).toBe("23514");
      await client.query("rollback to savepoint sp_last");
      expect(await flagOf(G1)).toBe(true);

      // Tocar otra columna del último global no se bloquea.
      await client.query(
        "update public.profiles set full_name = 'Guard Renombrado' where id = $1",
        [G1],
      );
      const { rows } = await client.query<{ full_name: string }>(
        "select full_name from public.profiles where id = $1",
        [G1],
      );
      expect(rows[0].full_name).toBe("Guard Renombrado");

      // Promover de vuelta también se puede.
      await client.query("update public.profiles set is_platform_admin = true where id = $1", [
        G2,
      ]);
      expect(await flagOf(G2)).toBe(true);
    } finally {
      await client.query("rollback");
    }
    expect(await flagOf(G1)).toBe(true);
    expect(await flagOf(G2)).toBe(true);
  });

  it("una sola sentencia que degrada a TODOS los globales a la vez es rechazada entera", async () => {
    await client.query("begin");
    try {
      await client.query(
        "update public.profiles set is_platform_admin = false where is_platform_admin and id not in ($1, $2)",
        [G1, G2],
      );
      const err = await expectSqlError(() =>
        client.query(
          "update public.profiles set is_platform_admin = false where id in ($1, $2)",
          [G1, G2],
        ),
      );
      expect(err).toBe("23514");
    } finally {
      await client.query("rollback").catch(() => undefined);
    }
    expect(await flagOf(G1)).toBe(true);
    expect(await flagOf(G2)).toBe(true);
  });

  it("una sola sentencia que borra a AMBOS globales es rechazada entera", async () => {
    await client.query("begin");
    try {
      await client.query(
        "update public.profiles set is_platform_admin = false where is_platform_admin and id not in ($1, $2)",
        [G1, G2],
      );
      const err = await expectSqlError(() =>
        client.query("delete from public.profiles where id in ($1, $2)", [G1, G2]),
      );
      expect(err).toBe("23514");
    } finally {
      await client.query("rollback").catch(() => undefined);
    }
    expect(await flagOf(G1)).toBe(true);
    expect(await flagOf(G2)).toBe(true);
  });

  it("admin_user_2fa_status: solo globales reciben filas; planifica sin factores", async () => {
    const asG1 = await asUser(G1, async (c) => {
      const { rows } = await c.query<{ user_id: string; has_verified_totp: boolean }>(
        "select user_id, has_verified_totp from public.admin_user_2fa_status() where user_id = any($1::uuid[])",
        [[G1, G2, PLAIN]],
      );
      return rows;
    });
    expect(asG1).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ user_id: G1, has_verified_totp: false }),
        expect.objectContaining({ user_id: G2, has_verified_totp: false }),
      ]),
    );

    const asPlain = await asUser(PLAIN, async (c) => {
      const { rows } = await c.query("select user_id from public.admin_user_2fa_status()");
      return rows;
    });
    expect(asPlain).toHaveLength(0);
  });

  it("anon no puede ejecutar ninguna de las dos funciones nuevas", async () => {
    async function asAnonOnce(sql: string, params?: unknown[]) {
      const c = await superuserClient();
      try {
        await c.query("begin");
        await c.query("set local role anon");
        await c.query(sql, params);
      } finally {
        await c.query("rollback").catch(() => undefined);
        await c.end();
      }
    }
    await expect(
      asAnonOnce("select public.admin_user_2fa_status()"),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asAnonOnce("update public.profiles set is_platform_admin = false where id = $1", [G1]),
    ).rejects.toMatchObject({ code: "42501" });
    expect(hotelId).toBeTruthy();
  });

  it("concurrencia: dos degradaciones simultáneas se serializan con el advisory lock (la segunda espera y luego decide)", async () => {
    const a = await superuserClient();
    const b = await superuserClient();
    try {
      // Solo A aísla al resto de globales en su vista; B no demota a nadie
      // antes de competir (su propio UPDATE tomaría el advisory lock).
      await a.query("begin");
      await a.query(
        "update public.profiles set is_platform_admin = false where is_platform_admin and id not in ($1, $2)",
        [G1, G2],
      );
      // A degrada G1 y retiene el advisory lock hasta commit/rollback.
      await a.query(
        "update public.profiles set is_platform_admin = false where id = $1",
        [G1],
      );

      // B intenta degradar G2 con lock_timeout corto: debe expirar esperando
      // el lock de A (55P03), lo que prueba la serialización sin colgar el test.
      await b.query("begin");
      await b.query("set local lock_timeout = '2s'");
      const bError = await b
        .query("update public.profiles set is_platform_admin = false where id = $1", [G2])
        .then(
          () => null,
          (e: unknown) => e as { code?: string },
        );
      expect(bError?.code).toBe("55P03");
      await b.query("rollback");

      // Al soltar A (rollback), B ya puede decidir con el conteo restaurado.
      await a.query("rollback");
      await b.query("begin");
      await b.query(
        "update public.profiles set is_platform_admin = false where is_platform_admin and id not in ($1, $2)",
        [G1, G2],
      );
      await b.query(
        "update public.profiles set is_platform_admin = false where id = $1",
        [G2],
      );
      await b.query("rollback");
    } finally {
      await a.end().catch(() => undefined);
      await b.end().catch(() => undefined);
    }
    expect(await flagOf(G1)).toBe(true);
    expect(await flagOf(G2)).toBe(true);
  });

  it("DELETE: borrar el último global falla; borrar uno de dos y un no-global funcionan (con rollback)", async () => {
    await client.query("begin");
    try {
      await client.query(
        "update public.profiles set is_platform_admin = false where is_platform_admin and id not in ($1, $2)",
        [G1, G2],
      );

      // Borrar uno de dos: funciona.
      await client.query("delete from public.profiles where id = $1", [G2]);
      const gone = await client.query<{ n: number }>(
        "select count(*)::int as n from public.profiles where id = $1",
        [G2],
      );
      expect(gone.rows[0].n).toBe(0);

      // Último global en esta tx: rechaza (23514) salvo que otro archivo haya
      // commiteado un global nuevo en el medio —en ese caso el borrado pasa
      // pero nunca es el último, y el rollback lo restaura igual.
      await client.query("savepoint sp_del");
      let delError: string | null = null;
      try {
        await client.query("delete from public.profiles where id = $1", [G1]);
      } catch (e) {
        delError = (e as { code?: string }).code ?? "unknown";
      }
      if (delError) {
        expect(delError).toBe("23514");
        await client.query("rollback to savepoint sp_del");
        expect(await flagOf(G1)).toBe(true);
      } else {
        const { rows: remain } = await client.query<{ n: number }>(
          "select count(*)::int as n from public.profiles where is_platform_admin",
        );
        expect(remain[0].n).toBeGreaterThanOrEqual(1);
        await client.query("rollback to savepoint sp_del");
        expect(await flagOf(G1)).toBe(true);
      }

      // No global: borra sin problema.
      await client.query("delete from public.profiles where id = $1", [PLAIN]);
    } finally {
      await client.query("rollback");
    }
    expect(await flagOf(G1)).toBe(true);
    expect(await flagOf(G2)).toBe(true);
  });
});
