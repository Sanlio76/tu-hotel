/**
 * Arranca un PostgreSQL efímero (sin Docker), aplica las migraciones y deja la
 * base lista para las pruebas de aislamiento, permisos y concurrencia.
 *
 * Emula lo mínimo de Supabase que las políticas necesitan: schema `auth`,
 * `auth.users` y `auth.uid()` leyendo el claim del JWT.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";

import { applyMigrations } from "../../scripts/apply-migrations";

export const PG_PORT = 55432;
export const PG_DATABASE = "app_test";

export function connectionString(database = PG_DATABASE): string {
  return `postgres://postgres:postgres@127.0.0.1:${PG_PORT}/${database}`;
}

const AUTH_BOOTSTRAP = `
create schema if not exists auth;

create table if not exists auth.users (
  id    uuid primary key,
  email text unique
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin';
  end if;
end;
$$;

grant usage on schema auth to authenticated;
grant select on auth.users to authenticated;
`;

export default async function setup() {
  const databaseDir = mkdtempSync(path.join(tmpdir(), "lg-pg-"));

  const pg = new EmbeddedPostgres({
    databaseDir,
    port: PG_PORT,
    user: "postgres",
    password: "postgres",
    persistent: false,
    onLog: () => {},
    onError: (message) => {
      const text = String(message);
      if (!text.includes("database system is ready")) {
        console.error("[pg]", text);
      }
    },
  });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase(PG_DATABASE);

  const client = new Client({ connectionString: connectionString() });
  await client.connect();

  try {
    await client.query(AUTH_BOOTSTRAP);
    const applied = await applyMigrations(client);
    console.log(`[db] migraciones aplicadas: ${applied.join(", ")}`);
  } finally {
    await client.end();
  }

  process.env.TEST_DATABASE_URL = connectionString();

  return async () => {
    await pg.stop();
  };
}
