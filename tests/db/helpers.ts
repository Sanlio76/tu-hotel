import { Client } from "pg";

export const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) {
  throw new Error(
    "TEST_DATABASE_URL no está definido. Ejecutá `npm run test:db` para arrancar PostgreSQL.",
  );
}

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

/**
 * Como `asUser`, pero CONFIRMA la transacción: útil para probar escrituras
 * (p. ej. create_booking) cuyo resultado debe persistir para aserciones
 * posteriores o para probar conflictos entre llamadas.
 */
export async function asUserCommitting<T>(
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
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}

/**
 * Ejecuta una consulta como usuario anónimo (rol `anon`, sin claim).
 * Útil para probar las políticas de lectura pública de la Etapa 3.
 */
export async function asAnon<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query("begin");
    await client.query("set local role anon");
    return await fn(client);
  } finally {
    await client.query("rollback");
    await client.end();
  }
}

/**
 * Como `asAnon`, pero CONFIRMA la transacción: para probar escrituras anónimas
 * (p. ej. create_web_booking) cuyo resultado debe persistir.
 */
export async function asAnonCommitting<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query("begin");
    await client.query("set local role anon");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}

/**
 * Como `asAnonCommitting`, pero con el rol service_role (lo que usa el servidor
 * con la clave de servicio): para RPC solo del servidor, como
 * create_web_booking_server.
 */
export async function asServiceCommitting<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query("begin");
    await client.query("set local role service_role");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}
