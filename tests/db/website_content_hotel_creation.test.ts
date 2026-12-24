import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * 0157: los hoteles creados después de la 0024 nacían sin fila en
 * website_content y el editor «guardaba» sobre 0 filas. La migración inserta
 * las faltantes, crea la fila en create_hotel y hace fallar a
 * publish_website_content si no hay fila que publicar.
 */

let client: Client;
let legacyHotelId: string;
let publishHotelId: string;
let createdByRpcId: string;

const PLATFORM = "c0157000-0001-4157-8157-000000000001";
const ADMIN = "c0157000-0002-4157-8157-000000000002";

async function createUser(id: string, email: string, isPlatformAdmin = false) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario QA', $2)
     on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
    [id, isPlatformAdmin],
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "wc-platform@demo.local", true);
  await createUser(ADMIN, "wc-admin@demo.local");

  // Hotel «legado» creado por inserción directa (sin pasar por create_hotel):
  // simula un alta posterior a la 0024, sin fila de website_content.
  legacyHotelId = await createHotel(client, "wc-legado-qa", "Hotel Legado QA");
  await addMember(client, legacyHotelId, ADMIN, "hotel_admin");

  publishHotelId = await createHotel(client, "wc-publish-qa", "Hotel Publish QA");
  await addMember(client, publishHotelId, ADMIN, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.website_content where hotel_id = any($1::uuid[])", [
    [createdByRpcId, legacyHotelId, publishHotelId].filter(Boolean),
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [legacyHotelId, publishHotelId].filter(Boolean),
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [legacyHotelId, publishHotelId].filter(Boolean),
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[PLATFORM, ADMIN]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[PLATFORM, ADMIN]]);
  await client.end();
});

async function contentRowCount(hotelId: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    "select count(*)::int as n from public.website_content where hotel_id = $1",
    [hotelId],
  );
  return rows[0].n;
}

describe("website_content en hoteles nuevos (0157)", () => {
  it("create_hotel crea la fila de website_content con los defaults", async () => {
    createdByRpcId = await asUserCommitting(PLATFORM, async (c) => {
      const r = await c.query<{ id: string }>(
        "select public.create_hotel('wc-nuevo-qa', 'Hotel Nuevo QA') as id",
      );
      return r.rows[0].id;
    });
    expect(await contentRowCount(createdByRpcId)).toBe(1);
    const { rows } = await client.query<{ draft: { tagline: string } }>(
      "select draft from public.website_content where hotel_id = $1",
      [createdByRpcId],
    );
    expect(rows[0].draft.tagline).toBe("");
  });

  it("create_hotel sigue exigiendo admin global", async () => {
    const code = await expectSqlError(() =>
      asUser(ADMIN, (c) => c.query("select public.create_hotel('wc-nope-qa', 'Nope')")),
    );
    expect(code).toBe("42501");
  });

  it("el backfill de la 0157 crea las filas faltantes y es idempotente", async () => {
    expect(await contentRowCount(legacyHotelId)).toBe(0);
    // La misma sentencia que aplica la migración 0157.
    const backfill = `insert into public.website_content (hotel_id)
       select id from public.hotels on conflict (hotel_id) do nothing`;
    await client.query(backfill);
    expect(await contentRowCount(legacyHotelId)).toBe(1);
    await client.query(backfill);
    expect(await contentRowCount(legacyHotelId)).toBe(1);
  });

  it("publish_website_content sin fila falla con no_data_found y no escribe nada", async () => {
    // El backfill de la prueba anterior crea filas para todos los hoteles:
    // acá se simula el hotel legado sin fila borrándola como superusuario.
    await client.query("delete from public.website_content where hotel_id = $1", [publishHotelId]);
    expect(await contentRowCount(publishHotelId)).toBe(0);
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.publish_website_content($1::uuid)", [publishHotelId]),
      ),
    );
    expect(code).toBe("P0002");
  });

  it("con fila creada, publicar copia el borrador a publicado", async () => {
    await client.query(
      `insert into public.website_content (hotel_id, draft)
       values ($1, jsonb_build_object('tagline', 'QA0157'))
       on conflict (hotel_id) do update set draft = excluded.draft`,
      [publishHotelId],
    );
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.publish_website_content($1::uuid)", [publishHotelId]),
    );
    const { rows } = await client.query<{ published: { tagline: string } }>(
      "select published from public.website_content where hotel_id = $1",
      [publishHotelId],
    );
    expect(rows[0].published.tagline).toBe("QA0157");
  });
});
