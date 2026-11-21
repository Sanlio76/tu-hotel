import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { Client } from "pg";

/**
 * Aplica las migraciones de `supabase/migrations` en orden alfabético,
 * cada una dentro de su propia transacción.
 */
export async function applyMigrations(
  client: Client,
  dir = path.join(process.cwd(), "supabase", "migrations"),
): Promise<string[]> {
  const files = (await readdir(dir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const sql = await readFile(path.join(dir, file), "utf8");

    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw new Error(
        `La migración ${file} falló: ${(error as Error).message}`,
      );
    }
  }

  return files;
}
