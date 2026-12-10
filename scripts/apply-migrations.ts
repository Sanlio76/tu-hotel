import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { Client } from "pg";

/**
 * Aplica las migraciones de `supabase/migrations` en orden alfabético, cada una
 * dentro de su propia transacción, y registra las ya aplicadas en
 * `public.schema_migrations` para no volver a ejecutarlas (idempotente).
 */
export async function applyMigrations(
  client: Client,
  dir = path.join(process.cwd(), "supabase", "migrations"),
  options: { skipFiles?: string[] } = {},
): Promise<string[]> {
  await client.query(`
    create table if not exists public.schema_migrations (
      filename   text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  // La tabla de control no es parte del negocio: no debe quedar expuesta.
  await client.query(
    "revoke all on public.schema_migrations from anon, authenticated;",
  );

  const files = (await readdir(dir))
    .filter((file) => file.endsWith(".sql"))
    .filter((file) => !(options.skipFiles ?? []).includes(file))
    .sort();

  const { rows } = await client.query<{ filename: string }>(
    "select filename from public.schema_migrations",
  );
  const applied = new Set(rows.map((row) => row.filename));

  const result: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = await readFile(path.join(dir, file), "utf8");

    await client.query("begin");
    try {
      await client.query(sql);
      await client.query(
        "insert into public.schema_migrations (filename) values ($1)",
        [file],
      );
      await client.query("commit");
      result.push(file);
    } catch (error) {
      await client.query("rollback");
      throw new Error(
        `La migración ${file} falló: ${(error as Error).message}`,
      );
    }
  }

  return result;
}
