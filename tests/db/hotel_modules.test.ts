import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;

const PLATFORM = "aaaaaaaa-aaaa-4aaa-8aaa-999999999999";
const HOTEL_ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-999999999999";

async function createUser(id: string, email: string, platformAdmin: boolean) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', $2)
     on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
    [id, platformAdmin],
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "modules-platform@demo.local", true);
  await createUser(HOTEL_ADMIN, "modules-hotel@demo.local", false);
  hotelId = await createHotel(client, "modules-hotel", "Hotel Módulos");
  await addMember(client, hotelId, HOTEL_ADMIN, "hotel_admin");
  await addMember(client, hotelId, PLATFORM, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [PLATFORM, HOTEL_ADMIN],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [PLATFORM, HOTEL_ADMIN],
  ]);
  await client.end();
});

describe("set_hotel_modules (0058)", () => {
  it("el platform admin guarda la lista y queda configurada", async () => {
    await asUserCommitting(PLATFORM, (c) =>
      c.query("select public.set_hotel_modules($1::uuid, array['rooms','bookings']::text[])", [
        hotelId,
      ]),
    );

    const { rows } = await client.query<{
      enabled_modules: string[];
      configured: boolean;
    }>(
      `select enabled_modules, coalesce((settings->>'modules_configured')::boolean, false) as configured
       from public.hotels where id = $1`,
      [hotelId],
    );
    expect(rows[0].enabled_modules).toEqual(["bookings", "rooms"]);
    expect(rows[0].configured).toBe(true);
  });

  it("el contexto de sesión incluye módulos y el flag", async () => {
    const ctx = await asUser(PLATFORM, async (c) => {
      const r = await c.query<{ get_session_context: Record<string, unknown> }>(
        "select public.get_session_context() as get_session_context",
      );
      return r.rows[0].get_session_context;
    });
    const hotels = ctx.hotels as Array<Record<string, unknown>>;
    expect(hotels[0].enabled_modules).toEqual(["bookings", "rooms"]);
    expect(hotels[0].modules_configured).toBe(true);
    expect(ctx.is_platform_admin).toBe(true);
  });

  it("un hotel_admin (no platform) no puede cambiar módulos", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(HOTEL_ADMIN, (c) =>
        c.query("select public.set_hotel_modules($1::uuid, array['rooms']::text[])", [
          hotelId,
        ]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("un módulo desconocido se rechaza", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(PLATFORM, (c) =>
        c.query("select public.set_hotel_modules($1::uuid, array['rooms','nope']::text[])", [
          hotelId,
        ]),
      ),
    );
    expect(code).toBe("23514");
  });

  it("'agenda' es un módulo válido del catálogo (0085)", async () => {
    await asUserCommitting(PLATFORM, (c) =>
      c.query("select public.set_hotel_modules($1::uuid, array['agenda','rooms']::text[])", [
        hotelId,
      ]),
    );
    const { rows } = await client.query<{ enabled_modules: string[] }>(
      `select enabled_modules from public.hotels where id = $1`,
      [hotelId],
    );
    expect(rows[0].enabled_modules).toEqual(["rooms", "agenda"]);
  });

  it("lista vacía explícita = ningún módulo (queda configurado)", async () => {
    await asUserCommitting(PLATFORM, (c) =>
      c.query("select public.set_hotel_modules($1::uuid, array[]::text[])", [hotelId]),
    );
    const { rows } = await client.query<{ enabled_modules: string[]; configured: boolean }>(
      `select enabled_modules, coalesce((settings->>'modules_configured')::boolean, false) as configured
       from public.hotels where id = $1`,
      [hotelId],
    );
    expect(rows[0].enabled_modules).toEqual([]);
    expect(rows[0].configured).toBe(true);
  });
});
