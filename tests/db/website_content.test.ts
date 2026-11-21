import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelPub: string;
let hotelPriv: string;

const USER_ADMIN = "11111111-8888-4888-8888-111111111111";
const USER_RECEP = "22222222-7777-4777-8777-222222222222";

const CONTENT = {
  tagline: "Tagline",
  description: "Descripción",
  contact: { phone: "000", email: "a@b.c", address: "x" },
  services: [{ title: "Wifi", description: "libre" }],
  gallery: [{ url: "https://example.com/1.jpg", alt: "uno" }],
};

beforeAll(async () => {
  client = await superuserClient();

  for (const [id, email] of [
    [USER_ADMIN, "website-a@demo.local"],
    [USER_RECEP, "website-rec@demo.local"],
  ] as const) {
    await client.query(
      `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
      [id, email],
    );
    await client.query(
      `insert into public.profiles (id, full_name, is_platform_admin)
       values ($1, 'Usuario', false) on conflict (id) do nothing`,
      [id],
    );
  }

  hotelPub = await createHotel(client, "website-pub", "Hotel Web Pub");
  hotelPriv = await createHotel(client, "website-priv", "Hotel Web Priv");
  await addMember(client, hotelPub, USER_ADMIN, "hotel_admin");
  await addMember(client, hotelPub, USER_RECEP, "reception");

  await client.query(
    `update public.hotels set published = true where id = $1`,
    [hotelPub],
  );

  await client.query(
    `insert into public.website_content (hotel_id, published, draft)
     values ($1, $2::jsonb, $2::jsonb), ($3, $2::jsonb, $2::jsonb)`,
    [hotelPub, JSON.stringify(CONTENT), hotelPriv],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.website_content where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [USER_ADMIN, USER_RECEP],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [USER_ADMIN, USER_RECEP],
  ]);
  await client.end();
});

describe("contenido del sitio (borrador + publicado)", () => {
  it("el administrador edita el borrador", async () => {
    const affected = await asUser(USER_ADMIN, async (c) => {
      const r = await c.query(
        `update public.website_content set draft = '{"tagline":"nueva"}'::jsonb where hotel_id = $1`,
        [hotelPub],
      );
      return r.rowCount ?? 0;
    });
    expect(affected).toBe(1);
  });

  it("recepción no puede editar el contenido", async () => {
    const affected = await asUser(USER_RECEP, async (c) => {
      const r = await c.query(
        `update public.website_content set draft = '{"tagline":"intruso"}'::jsonb where hotel_id = $1`,
        [hotelPub],
      );
      return r.rowCount ?? 0;
    });
    expect(affected).toBe(0);
  });

  it("anon lee la versión publicada del hotel publicado", async () => {
    const rows = await asAnon(async (c) => {
      const r = await c.query(
        "select published from public.website_content where hotel_id = $1",
        [hotelPub],
      );
      return r.rows;
    });
    expect(rows.length).toBe(1);
  });

  it("anon no lee el borrador", async () => {
    const code = await expectSqlError(() =>
      asAnon((c) =>
        c.query("select draft from public.website_content where hotel_id = $1", [
          hotelPub,
        ]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("anon no lee contenido de un hotel no publicado", async () => {
    const rows = await asAnon(async (c) => {
      const r = await c.query(
        "select published from public.website_content where hotel_id = $1",
        [hotelPriv],
      );
      return r.rows;
    });
    expect(rows.length).toBe(0);
  });

  it("el administrador A no lee el contenido del hotel B", async () => {
    const count = await asUser(USER_ADMIN, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*) from public.website_content where hotel_id = $1",
        [hotelPriv],
      );
      return Number(r.rows[0].count);
    });
    expect(count).toBe(0);
  });
});
