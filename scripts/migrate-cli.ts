/**
 * Aplica las migraciones a la base indicada por DATABASE_URL.
 * Carga `.env.local` si existe, sin imprimir sus valores.
 *
 * Uso: npm run db:migrate
 */
import { existsSync } from "node:fs";

import { Client } from "pg";

import { applyMigrations } from "./apply-migrations";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error(
      "Falta DATABASE_URL en .env.local. Ver docs/04_ENTORNOS_Y_STAGING.md.",
    );
    process.exit(1);
  }

  const client = new Client({
    connectionString,
    ssl: connectionString.includes("supabase.co") ||
      connectionString.includes("supabase.com")
      ? { rejectUnauthorized: false }
      : undefined,
  });

  await client.connect();

  try {
    const files = await applyMigrations(client);
    console.log(`Migraciones aplicadas (${files.length}):`);
    for (const file of files) console.log(` - ${file}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
