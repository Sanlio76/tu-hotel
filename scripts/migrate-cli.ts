/**
 * Aplica las migraciones a la base indicada por DATABASE_URL.
 * Uso: DATABASE_URL=postgres://... npm run db:migrate
 */
import { Client } from "pg";

import { applyMigrations } from "./apply-migrations";

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error("Falta DATABASE_URL.");
    process.exit(1);
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    const files = await applyMigrations(client);
    console.log(`Migraciones aplicadas (${files.length}): ${files.join(", ")}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
