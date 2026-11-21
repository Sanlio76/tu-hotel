import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, expectSqlError, superuserClient } from "./helpers";

let client: Client;
let hotelPub: string;
let hotelPriv: string;

beforeAll(async () => {
  client = await superuserClient();

  hotelPub = (
    await client.query(
      `insert into public.hotels (slug, name, status, published)
       values ('blocks-pub', 'Pub', 'active', true) returning id`,
    )
  ).rows[0].id;
  hotelPriv = (
    await client.query(
      `insert into public.hotels (slug, name, status, published)
       values ('blocks-priv', 'Priv', 'active', false) returning id`,
    )
  ).rows[0].id;

  await client.query(
    `insert into public.room_blocks (hotel_id, reason, check_in, check_out)
     values ($1, 'Mantenimiento', '2028-01-10', '2028-01-12')`,
    [hotelPub],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.room_blocks where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.hotels where id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.end();
});

describe("bloques públicos (feed iCal)", () => {
  it("anon lee los bloqueos de un hotel publicado", async () => {
    const rows = await asAnon(async (c) => {
      const r = await c.query<{ reason: string }>(
        "select reason from public.hotel_blocks($1::uuid)",
        [hotelPub],
      );
      return r.rows;
    });
    expect(rows.length).toBe(1);
    expect(rows[0].reason).toBe("Mantenimiento");
  });

  it("anon no lee los bloqueos de un hotel no publicado", async () => {
    const code = await expectSqlError(() =>
      asAnon((c) => c.query("select * from public.hotel_blocks($1::uuid)", [hotelPriv])),
    );
    expect(code).toBe("42501");
  });
});
