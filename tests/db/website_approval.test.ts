import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Aprobación de publicación del sitio (0145, M14): quien edita propone;
 * un administrador del hotel distinto del autor aprueba (pasa a publicado)
 * o rechaza con motivo. El autor no puede aprobarse a sí mismo.
 */

let client: Client;
let hotelA: string;
let hotelB: string;

const ADMIN = "85000040-0040-4800-8500-000000000040";
const ADMIN2 = "85000045-0045-4800-8500-000000000045";
const CONTENT = "85000042-0042-4800-8500-000000000042";
const OTHER = "85000043-0043-4800-8500-000000000043";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

function propose(user: string, hotel: string, content: unknown) {
  return asUserCommitting(user, (c) =>
    c.query("select public.propose_website_publication($1, $2::jsonb)", [hotel, JSON.stringify(content)]),
  );
}
function approve(user: string, hotel: string) {
  return asUserCommitting(user, (c) => c.query("select public.approve_website_publication($1)", [hotel]));
}
function reject(user: string, hotel: string, reason: string) {
  return asUserCommitting(user, (c) =>
    c.query("select public.reject_website_publication($1, $2)", [hotel, reason]),
  );
}
async function expectErrorMessage(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Se esperaba un error de base de datos y no ocurrió.");
}
async function contentRow(hotel: string) {
  const { rows } = await client.query<{ published: unknown; draft: unknown; pending: unknown }>(
    "select published, draft, pending from public.website_content where hotel_id = $1",
    [hotel],
  );
  return rows[0];
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "appr-admin@demo.local");
  await createUser(ADMIN2, "appr-admin2@demo.local");
  await createUser(CONTENT, "appr-content@demo.local");
  await createUser(OTHER, "appr-other@demo.local");
  hotelA = await createHotel(client, "appr-hotel", "Hotel Aprobación");
  hotelB = await createHotel(client, "appr-otro", "Hotel Aprobación Otro");
  await addMember(client, hotelA, ADMIN, "hotel_admin");
  await addMember(client, hotelA, ADMIN2, "hotel_admin");
  await addMember(client, hotelA, CONTENT, "content");
  await addMember(client, hotelB, OTHER, "hotel_admin");
  for (const h of [hotelA, hotelB]) {
    await client.query(
      `insert into public.website_content (hotel_id, draft, published) values ($1, '{"v":1}'::jsonb, '{"v":1}'::jsonb)`,
      [h],
    );
  }
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.website_content where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [[hotelA, hotelB]]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, ADMIN2, CONTENT, OTHER]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, ADMIN2, CONTENT, OTHER]]);
  await client.end();
});

describe("aprobación de publicación del sitio (0145)", () => {
  it("la propuesta del editor la aprueba un admin distinto y pasa a publicado", async () => {
    await propose(CONTENT, hotelA, { v: 2 });
    let row = await contentRow(hotelA);
    expect(row.pending).toEqual({ v: 2 });
    expect(row.published).toEqual({ v: 1 });

    // El propio editor (no admin) no puede aprobar.
    expect(await expectSqlError(() => approve(CONTENT, hotelA))).toBe("42501");

    await approve(ADMIN, hotelA);
    row = await contentRow(hotelA);
    expect(row.published).toEqual({ v: 2 });
    expect(row.draft).toEqual({ v: 2 });
    expect(row.pending).toBeNull();
  });

  it("un admin no puede aprobar su propia propuesta", async () => {
    await propose(ADMIN, hotelA, { v: 3 });
    expect(await expectSqlError(() => approve(ADMIN, hotelA))).toBe("42501");
    expect(await expectErrorMessage(() => approve(ADMIN, hotelA))).toContain("distinto del autor");

    await approve(ADMIN2, hotelA);
    const row = await contentRow(hotelA);
    expect(row.published).toEqual({ v: 3 });
  });

  it("rechazo con motivo: descarta la propuesta sin tocar lo publicado", async () => {
    await propose(CONTENT, hotelA, { v: 4 });
    expect(await expectSqlError(() => reject(ADMIN2, hotelA, "ab"))).toBe("23514");

    await reject(ADMIN2, hotelA, "No convence el diseño");
    const row = await contentRow(hotelA);
    expect(row.pending).toBeNull();
    expect(row.published).toEqual({ v: 3 });
  });

  it("sin propuesta pendiente P0002; admin de otro hotel 42501", async () => {
    expect(await expectSqlError(() => approve(ADMIN, hotelA))).toBe("P0002");

    await propose(CONTENT, hotelA, { v: 5 });
    expect(await expectSqlError(() => approve(OTHER, hotelA))).toBe("42501");
    expect(await expectSqlError(() => reject(OTHER, hotelA, "Motivo válido"))).toBe("42501");
  });
});
