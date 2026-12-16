import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Plantillas propias del sitio por hotel (0139, M10): máximo 3 por hotel
 * (la cuarta reemplaza a la más antigua), aislamiento y permiso
 * `website.edit`, auditoría sin el contenido.
 */

let client: Client;
let hotelId: string;
let otherHotelId: string;

const ADMIN = "70000040-0040-4700-8700-000000000040";
const RECEP = "70000041-0041-4700-8700-000000000041";
const OTHER = "70000042-0042-4700-8700-000000000042";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

const contentWith = (marker: string) => ({
  theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
  canvas: {
    width: 1000,
    height: 600,
    background: "#ffffff",
    objects: [{ id: "obj-1", type: "text", x: 10, y: 10, w: 200, h: 40, text: marker, fontSize: 20, color: "#22302c" }],
  },
});

async function createTemplate(user: string, hotel: string, name: string, marker: string): Promise<string> {
  return asUserCommitting(user, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      "select public.create_website_template($1, $2, $3::jsonb) as id",
      [hotel, name, JSON.stringify(contentWith(marker))],
    );
    return rows[0].id;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "savedtpl-admin@demo.local");
  await createUser(RECEP, "savedtpl-recep@demo.local");
  await createUser(OTHER, "savedtpl-other@demo.local");
  hotelId = await createHotel(client, "savedtpl-hotel", "Hotel Plantillas");
  otherHotelId = await createHotel(client, "savedtpl-otro", "Hotel Plantillas Otro");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  await addMember(client, otherHotelId, OTHER, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.website_saved_templates where hotel_id = any($1::uuid[])", [
    [hotelId, otherHotelId],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotelId, otherHotelId]]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [[hotelId, otherHotelId]]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER]]);
  await client.end();
});

describe("plantillas propias del sitio (0139)", () => {
  it("guarda hasta 3 por hotel: la cuarta elimina la más antigua, sin afectar a otro hotel", async () => {
    const ids: string[] = [];
    for (const [name, marker] of [
      ["Propia uno", "MarcaUno"],
      ["Propia dos", "MarcaDos"],
      ["Propia tres", "MarcaTres"],
    ] as const) {
      ids.push(await createTemplate(ADMIN, hotelId, name, marker));
      // Pequeña separación para que created_at distinga el orden.
      await client.query("select pg_sleep(0.01)");
    }
    const fourth = await createTemplate(ADMIN, hotelId, "Propia cuatro", "MarcaCuatro");

    const { rows } = await client.query<{ id: string; name: string }>(
      "select id, name from public.website_saved_templates where hotel_id = $1 order by created_at desc, id desc",
      [hotelId],
    );
    expect(rows.map((r) => r.name)).toEqual(["Propia cuatro", "Propia tres", "Propia dos"]);
    expect(rows.some((r) => r.id === ids[0])).toBe(false);
    expect(rows.some((r) => r.id === fourth)).toBe(true);

    const otherId = await createTemplate(OTHER, otherHotelId, "Propia ajena", "MarcaAjena");
    expect(otherId).toBeTruthy();
    const { rows: mine } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.website_saved_templates where hotel_id = $1",
      [hotelId],
    );
    expect(mine[0].n).toBe(3);
  });

  it("permisos y aislamiento: sin website.edit no guarda ni borra; otro hotel no lee las de este", async () => {
    expect(
      await expectSqlError(() => createTemplate(RECEP, hotelId, "De recepción", "MarcaRecep")),
    ).toBe("42501");
    expect(
      await expectSqlError(() => createTemplate(OTHER, hotelId, "De otro hotel", "MarcaOtro")),
    ).toBe("42501");

    const { rows: asOther } = await (async () => {
      const { asUser } = await import("./helpers");
      return asUser(OTHER, async (c) =>
        c.query("select id from public.website_saved_templates where hotel_id = $1", [hotelId]),
      );
    })();
    expect(asOther).toEqual([]);

    const { rows: one } = await client.query<{ id: string }>(
      "select id from public.website_saved_templates where hotel_id = $1 limit 1",
      [hotelId],
    );
    expect(
      await expectSqlError(() =>
        asUserCommitting(RECEP, (c) => c.query("select public.delete_website_template($1)", [one[0].id])),
      ),
    ).toBe("42501");
  });

  it("validaciones: nombre corto y contenido no objeto se rechazan; borrar inexistente es no_data_found", async () => {
    expect(await expectSqlError(() => createTemplate(ADMIN, hotelId, "x", "MarcaX"))).toBe("23514");
    const badContent = await expectSqlError(() =>
      asUserCommitting(ADMIN, async (c) => {
        await c.query("select public.create_website_template($1, 'Contenido malo', '[1,2]'::jsonb)", [hotelId]);
      }),
    );
    expect(badContent).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUserCommitting(ADMIN, (c) =>
          c.query("select public.delete_website_template('70000099-0099-4700-8700-000000000099'::uuid)"),
        ),
      ),
    ).toBe("P0002");
  });

  it("auditoría sin contenido: el detalle guarda nombre e ids, no el texto del diseño", async () => {
    const { rows } = await client.query<{ detail_text: string }>(
      `select detail::text as detail_text from public.audit_log
       where hotel_id = $1 and entity = 'website_template' order by created_at desc limit 5`,
      [hotelId],
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.detail_text).not.toContain("MarcaUno");
      expect(r.detail_text).not.toContain("MarcaCuatro");
    }
  });

  it("borrar una plantilla la elimina y no toca las demás", async () => {
    const { rows: before } = await client.query<{ id: string }>(
      "select id from public.website_saved_templates where hotel_id = $1 order by created_at desc limit 1",
      [hotelId],
    );
    await asUserCommitting(ADMIN, (c) => c.query("select public.delete_website_template($1)", [before[0].id]));
    const { rows: after } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.website_saved_templates where hotel_id = $1",
      [hotelId],
    );
    expect(after[0].n).toBe(2);
  });
});
