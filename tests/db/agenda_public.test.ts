import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asAnon,
  asAnonCommitting,
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let hotel2Id: string;
let orgId: string;
let publishedEventId: string;
let draftEventId: string;

const PLATFORM = "c1111111-1111-4111-8111-111111111111";
const EDITOR = "c2222222-2222-4222-8222-222222222222";
const HOTEL_ADMIN = "c3333333-3333-4333-8333-333333333333";
const HOTEL_RECEPTION = "c4444444-4444-4444-8444-444444444444";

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

async function rpcAs<T>(userId: string, sql: string, params: unknown[]): Promise<T> {
  const result = await asUserCommitting(userId, (c) => c.query(sql, params));
  return (result.rows[0] as Record<string, T>)[Object.keys(result.rows[0])[0]] as T;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "agenda-public-platform@demo.local", true);
  await createUser(EDITOR, "agenda-public-editor@demo.local", false);
  await createUser(HOTEL_ADMIN, "agenda-public-hotel@demo.local", false);
  await createUser(HOTEL_RECEPTION, "agenda-public-recep@demo.local", false);

  hotelId = await createHotel(client, "agenda-public-hotel", "Hotel Público");
  await client.query(
    "update public.hotels set city = 'chascomus', published = true where id = $1",
    [hotelId],
  );
  await addMember(client, hotelId, HOTEL_ADMIN, "hotel_admin");
  await addMember(client, hotelId, HOTEL_RECEPTION, "reception");

  hotel2Id = await createHotel(client, "agenda-public-hotel2", "Hotel Otra Ciudad");
  await client.query(
    "update public.hotels set city = 'dolores', published = true where id = $1",
    [hotel2Id],
  );

  const { rows } = await client.query<{ id: string }>(
    `insert into public.agenda_organizers (name, kind, city, status)
     values ('Muni Público', 'municipal', 'chascomus', 'active') returning id`,
  );
  orgId = rows[0].id;
  await asUserCommitting(PLATFORM, (c) =>
    c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [EDITOR, orgId]),
  );

  const mkEvent = async (title: string, status: string) => {
    const { rows: ev } = await client.query<{ id: string }>(
      `insert into public.agenda_events (organizer_id, city, title, summary, description, category, venue_name, status, published_at)
       values ($1, 'chascomus', $2, 'Resumen', 'Descripción completa.', 'musica', 'Plaza', $3, case when $3 = 'published' then now() else null end)
       returning id`,
      [orgId, title, status],
    );
    await client.query(
      `insert into public.agenda_event_occurrences (event_id, starts_at, ends_at)
       values ($1, now() + interval '2 days', now() + interval '2 days 2 hours')`,
      [ev[0].id],
    );
    return ev[0].id;
  };
  publishedEventId = await mkEvent("Evento Público", "published");
  draftEventId = await mkEvent("Evento Borrador", "draft");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.agenda_events where organizer_id = $1", [orgId]);
  await client.query("delete from public.agenda_editors where user_id = $1", [EDITOR]);
  await client.query("delete from public.agenda_organizers where id = $1", [orgId]);
  for (const hid of [hotelId, hotel2Id]) {
    await client.query("delete from public.memberships where hotel_id = $1", [hid]);
    await client.query("delete from public.roles where hotel_id = $1", [hid]);
  }
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [PLATFORM, EDITOR, HOTEL_ADMIN, HOTEL_RECEPTION],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [PLATFORM, EDITOR, HOTEL_ADMIN, HOTEL_RECEPTION],
  ]);
  await client.end();
});

describe("agenda pública: estadísticas y destacados (0079)", () => {
  it("record_agenda_stat suma contadores como anon", async () => {
    await asAnonCommitting(async (c) => {
      await c.query(
        "select public.record_agenda_stat($1::uuid, $2::uuid, $3::date, 'views')",
        [publishedEventId, hotelId, "2099-01-01"],
      );
      await c.query(
        "select public.record_agenda_stat($1::uuid, $2::uuid, $3::date, 'views')",
        [publishedEventId, hotelId, "2099-01-01"],
      );
      await c.query(
        "select public.record_agenda_stat($1::uuid, $2::uuid, $3::date, 'shares')",
        [publishedEventId, hotelId, "2099-01-01"],
      );
    });
    const { rows } = await client.query<{ views: number; shares: number }>(
      "select views, shares from public.agenda_event_stats where event_id = $1 and hotel_id = $2 and day = '2099-01-01'",
      [publishedEventId, hotelId],
    );
    expect(rows[0].views).toBe(2);
    expect(rows[0].shares).toBe(1);
  });

  it("record_agenda_stat rechaza borradores, hoteles de otra ciudad y tipos inválidos", async () => {
    const draftCode = await expectSqlError(() =>
      asAnon((c) =>
        c.query("select public.record_agenda_stat($1::uuid, $2::uuid, $3::date, 'views')", [
          draftEventId,
          hotelId,
          "2099-01-01",
        ]),
      ),
    );
    expect(draftCode).toBe("23514");

    const cityCode = await expectSqlError(() =>
      asAnon((c) =>
        c.query("select public.record_agenda_stat($1::uuid, $2::uuid, $3::date, 'views')", [
          publishedEventId,
          hotel2Id,
          "2099-01-01",
        ]),
      ),
    );
    expect(cityCode).toBe("23514");

    const kindCode = await expectSqlError(() =>
      asAnon((c) =>
        c.query("select public.record_agenda_stat($1::uuid, $2::uuid, $3::date, 'bogus')", [
          publishedEventId,
          hotelId,
          "2099-01-01",
        ]),
      ),
    );
    expect(kindCode).toBe("23514");
  });

  it("el hotel destaca su evento publicado (admin y recepción); sin permiso no", async () => {
    await rpcAs(HOTEL_ADMIN, "select public.set_agenda_hotel_highlight($1::uuid, $2::uuid, true)", [
      hotelId,
      publishedEventId,
    ]);
    const seen = await asUser(HOTEL_RECEPTION, async (c) => {
      const { rows } = await c.query<{ n: number }>(
        "select count(*)::int as n from public.agenda_hotel_highlights where hotel_id = $1",
        [hotelId],
      );
      return rows[0].n;
    });
    expect(seen).toBe(1);

    // Un usuario sin agenda.highlight no puede destacar (editor sin membresía).
    const code = await expectSqlError(() =>
      rpcAs(EDITOR, "select public.set_agenda_hotel_highlight($1::uuid, $2::uuid, true)", [
        hotelId,
        publishedEventId,
      ]),
    );
    expect(code).toBe("42501");

    await rpcAs(HOTEL_RECEPTION, "select public.set_agenda_hotel_highlight($1::uuid, $2::uuid, false)", [
      hotelId,
      publishedEventId,
    ]);
    const { rows } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.agenda_hotel_highlights where hotel_id = $1",
      [hotelId],
    );
    expect(rows[0].n).toBe(0);
  });

  it("destacar un borrador se rechaza", async () => {
    const code = await expectSqlError(() =>
      rpcAs(HOTEL_ADMIN, "select public.set_agenda_hotel_highlight($1::uuid, $2::uuid, true)", [
        hotelId,
        draftEventId,
      ]),
    );
    expect(code).toBe("23514");
  });

  it("agenda_editor_stats: totales del organizador sin hotel_id ni nombres", async () => {
    const rows = await asUserCommitting(EDITOR, async (c) => {
      const res = await c.query<Record<string, unknown>>(
        "select * from public.agenda_editor_stats($1::uuid)",
        [publishedEventId],
      );
      return res.rows;
    });
    expect(rows.length).toBe(1);
    expect(rows[0].views).toBe(2);
    expect(rows[0].shares).toBe(1);
    expect(rows[0].hotels_count).toBe(1);
    expect(Object.keys(rows[0])).not.toContain("hotel_id");

    // Un usuario de hotel no es editor: la RPC lo rechaza.
    const code = await expectSqlError(() =>
      asUserCommitting(HOTEL_ADMIN, (c) =>
        c.query("select * from public.agenda_editor_stats($1::uuid)", [publishedEventId]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("agenda_featured solo se lee para eventos publicados", async () => {
    await client.query(
      "insert into public.agenda_featured (event_id, from_date, to_date) values ($1, '2099-01-01', '2099-01-03')",
      [publishedEventId],
    );
    await client.query(
      "insert into public.agenda_featured (event_id, from_date, to_date) values ($1, '2099-01-01', '2099-01-03')",
      [draftEventId],
    );
    const visible = await asAnon(async (c) => {
      const { rows } = await c.query<{ event_id: string }>(
        "select event_id from public.agenda_featured",
      );
      return rows.map((r) => r.event_id);
    });
    expect(visible).toEqual([publishedEventId]);
  });
});
