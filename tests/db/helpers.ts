import { Client } from "pg";

export const connectionString =
  process.env.TEST_DATABASE_URL ??
  "postgres://postgres:postgres@127.0.0.1:55432/app_test";

export async function superuserClient(): Promise<Client> {
  const client = new Client({ connectionString });
  await client.connect();
  return client;
}

/**
 * Ejecuta una consulta con la identidad de un usuario autenticado:
 * rol `authenticated` + claim `sub`, igual que en Supabase.
 */
export async function asUser<T>(
  userId: string | null,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    return await fn(client);
  } finally {
    await client.query("rollback");
    await client.end();
  }
}

/** Ejecuta y devuelve el código SQLSTATE del error esperado. */
export async function expectSqlError(
  fn: () => Promise<unknown>,
): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
  throw new Error("Se esperaba un error de base de datos y no ocurrió.");
}
