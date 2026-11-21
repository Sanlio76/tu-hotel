import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, expectSqlError, superuserClient } from "./helpers";

let client: Client;
let hotelPublic: string;
let hotelPrivate: string;
let hotelSuspended: string;

beforeAll(async () => {
  client = await superuserClient();

  hotelPublic = (
    await client.query<{ id: string }>(
      `insert into public.hotels (slug, name, status, published)
       values ('publico', 'Hotel Público', 'active', true) returning id`,
    )
  ).rows[0].id;
  hotelPrivate = (
    await client.query<{ id: string }>(
      `insert into public.hotels (slug, name, status, published)
       values ('privado', 'Hotel Privado', 'active', false) returning id`,
    )
  ).rows[0].id;
  hotelSuspended = (
    await client.query<{ id: string }>(
      `insert into public.hotels (slug, name, status, published)
       values ('suspendido', 'Hotel Suspendido', 'suspended', true) returning id`,
    )
  ).rows[0].id;

  const catPublic = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, base_price_cents)
     values ($1, 'Cat Publica', 'cat-publica', 50000) returning id`,
    [hotelPublic],
  );
  const catPrivate = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code)
     values ($1, 'Cat Privada', 'cat-privada') returning id`,
    [hotelPrivate],
  );

  await client.query(
    `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'pub-101')`,
    [hotelPublic, catPublic.rows[0].id],
  );
  await client.query(
    `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'priv-201')`,
    [hotelPrivate, catPrivate.rows[0].id],
  );
  await client.query(
    `insert into public.rooms (hotel_id, code) values ($1, 'susp-301')`,
    [hotelSuspended],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelPublic, hotelPrivate, hotelSuspended],
  ]);
  await client.query(
    "delete from public.room_categories where hotel_id = any($1::uuid[])",
    [[hotelPublic, hotelPrivate, hotelSuspended]],
  );
  await client.query("delete from public.hotels where id = any($1::uuid[])", [
    [hotelPublic, hotelPrivate, hotelSuspended],
  ]);
  await client.end();
});

describe("lectura pública anónima", () => {
  it("anon ve el hotel publicado y no los demás", async () => {
    const slugs = await asAnon(async (c) => {
      const r = await c.query<{ slug: string }>(
        "select slug from public.hotels",
      );
      return r.rows.map((row) => row.slug);
    });

    expect(slugs).toContain("publico");
    expect(slugs).not.toContain("privado");
    expect(slugs).not.toContain("suspendido");
  });

  it("anon ve solo las habitaciones del hotel publicado", async () => {
    const codes = await asAnon(async (c) => {
      const r = await c.query<{ code: string }>(
        "select code from public.rooms",
      );
      return r.rows.map((row) => row.code);
    });

    expect(codes).toContain("pub-101");
    expect(codes).not.toContain("priv-201");
    expect(codes).not.toContain("susp-301");
  });

  it("anon no ve categorías de hoteles no publicados", async () => {
    const names = await asAnon(async (c) => {
      const r = await c.query<{ name: string }>(
        "select name from public.room_categories",
      );
      return r.rows.map((row) => row.name);
    });

    expect(names).toContain("Cat Publica");
    expect(names).not.toContain("Cat Privada");
  });

  it("anon no puede escribir en hoteles ni habitaciones", async () => {
    const hotelCode = await expectSqlError(() =>
      asAnon((c) =>
        c.query(`insert into public.hotels (slug, name) values ('hack', 'Hack')`),
      ),
    );
    const roomCode = await expectSqlError(() =>
      asAnon((c) =>
        c.query(`insert into public.rooms (hotel_id, code) values ($1, '999')`, [
          hotelPublic,
        ]),
      ),
    );

    expect(hotelCode).toBe("42501");
    expect(roomCode).toBe("42501");
  });

  it("anon no puede leer reservas ni huéspedes", async () => {
    const bookingsCode = await expectSqlError(() =>
      asAnon((c) => c.query("select count(*) from public.bookings")),
    );
    const guestsCode = await expectSqlError(() =>
      asAnon((c) => c.query("select count(*) from public.guests")),
    );

    expect(bookingsCode).toBe("42501");
    expect(guestsCode).toBe("42501");
  });
});
