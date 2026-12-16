import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Respaldo del hotel (0140, M11): permiso propio `backup.download` solo
 * para el rol dueño/administrador, espejo para el admin global, y
 * auditoría del acto sin contenido (`request_hotel_backup`).
 */

let client: Client;
let hotelId: string;
let otherHotelId: string;

const ADMIN = "80000040-0040-4800-8800-000000000040";
const RECEP = "80000041-0041-4800-8800-000000000041";
const OTHER = "80000042-0042-4800-8800-000000000042";
const PLATFORM = "80000043-0043-4800-8800-000000000043";
const MISSING_HOTEL = "80000099-0099-4800-8800-000000000099";

async function createUser(id: string, email: string, platformAdmin = false) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', $2) on conflict (id) do update set is_platform_admin = $2`,
    [id, platformAdmin],
  );
}

function requestBackup(user: string, hotel: string) {
  return asUserCommitting(user, (c) => c.query("select public.request_hotel_backup($1)", [hotel]));
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "bkp-admin@demo.local");
  await createUser(RECEP, "bkp-recep@demo.local");
  await createUser(OTHER, "bkp-other@demo.local");
  await createUser(PLATFORM, "bkp-platform@demo.local", true);
  hotelId = await createHotel(client, "bkp-hotel", "Hotel Respaldo");
  otherHotelId = await createHotel(client, "bkp-otro", "Hotel Respaldo Otro");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  await addMember(client, otherHotelId, OTHER, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  // audit_log es inmutable (sin DELETE a propósito): sus filas quedan en la base efímera de tests.
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotelId, otherHotelId]]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [[hotelId, otherHotelId]]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER, PLATFORM]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER, PLATFORM]]);
  await client.end();
});

describe("respaldo del hotel: permiso y auditoría (0140)", () => {
  it("el permiso existe y lo tiene solo el dueño/administrador del hotel", async () => {
    const { rows } = await client.query<{ description: string | null }>(
      "select description from public.permissions where module = 'backup' and action = 'download'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].description).toContain("respaldo");

    const has = async (user: string, hotel: string) => {
      const { rows: r } = await asUser(user, (c) =>
        c.query<{ ok: boolean }>("select public.has_permission($1, 'backup', 'download') as ok", [hotel]),
      );
      return r[0].ok;
    };
    expect(await has(ADMIN, hotelId)).toBe(true);
    expect(await has(RECEP, hotelId)).toBe(false);
    expect(await has(OTHER, hotelId)).toBe(false);
    expect(await has(OTHER, otherHotelId)).toBe(true);
  });

  it("request_hotel_backup audita para el administrador y para el admin global; para recepción y para otro hotel, 42501", async () => {
    await requestBackup(ADMIN, hotelId);
    await requestBackup(PLATFORM, hotelId);

    expect(await expectSqlError(() => requestBackup(RECEP, hotelId))).toBe("42501");
    expect(await expectSqlError(() => requestBackup(OTHER, hotelId))).toBe("42501");
    expect(await expectSqlError(() => requestBackup(PLATFORM, MISSING_HOTEL))).toBe("P0002");

    const { rows } = await client.query<{ actor_user_id: string; detail_text: string }>(
      `select actor_user_id, detail::text as detail_text from public.audit_log
       where hotel_id = $1 and entity = 'hotel_backup' and action = 'export'
       order by created_at`,
      [hotelId],
    );
    expect(rows.map((r) => r.actor_user_id)).toEqual([ADMIN, PLATFORM]);
    for (const r of rows) {
      // Sin contenido: solo formato y versión.
      expect(r.detail_text).toContain('"format"');
      expect(r.detail_text).not.toContain("access_token");
    }
  });
});
