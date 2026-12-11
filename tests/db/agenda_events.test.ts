import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asAnon,
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let orgMunicipal: string;
let orgPrivate: string;
let orgOtherCity: string;

const PLATFORM = "b1111111-1111-4111-8111-111111111111";
const EDITOR_MUNI = "b2222222-2222-4222-8222-222222222222";
const EDITOR_PRIV = "b3333333-3333-4333-8333-333333333333";
const EDITOR_OTHER = "b4444444-4444-4444-8444-444444444444";
const HOTEL_ADMIN = "b5555555-5555-4555-8555-555555555555";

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

async function rpc<T>(userId: string, sql: string, params: unknown[]): Promise<T> {
  const result = await asUserCommitting(userId, (c) => c.query(sql, params));
  return (result.rows[0] as Record<string, T>)[Object.keys(result.rows[0])[0]] as T;
}

const EVENT_PARAMS = (title: string) => [
  title,
  "Resumen del evento",
  "Descripción completa del evento.",
  "musica",
  "Plaza principal",
  "Calle 1",
  null,
  null,
  true,
  null,
  null,
  "{}",
  null,
  null,
  null,
];

const CREATE_EVENT_SQL = `select public.create_agenda_event($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15) as id`;

async function createEventWithOccurrence(userId: string, title: string): Promise<string> {
  const id = await rpc<string>(userId, CREATE_EVENT_SQL, EVENT_PARAMS(title));
  await rpc<string>(userId, "select public.add_agenda_occurrence($1::uuid, $2::timestamptz, $3::timestamptz, null) as id", [
    id,
    "2099-01-10T20:00:00Z",
    "2099-01-10T23:00:00Z",
  ]);
  return id;
}

async function eventStatus(eventId: string): Promise<string> {
  const { rows } = await client.query<{ status: string }>(
    "select status from public.agenda_events where id = $1",
    [eventId],
  );
  return rows[0].status;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "agenda-events-platform@demo.local", true);
  await createUser(EDITOR_MUNI, "agenda-events-muni@demo.local", false);
  await createUser(EDITOR_PRIV, "agenda-events-priv@demo.local", false);
  await createUser(EDITOR_OTHER, "agenda-events-other@demo.local", false);
  await createUser(HOTEL_ADMIN, "agenda-events-hotel@demo.local", false);

  hotelId = await createHotel(client, "agenda-events-hotel", "Hotel Eventos");
  await client.query("update public.hotels set city = 'chascomus', published = true where id = $1", [
    hotelId,
  ]);
  await addMember(client, hotelId, HOTEL_ADMIN, "hotel_admin");

  const { rows } = await client.query<{ id: string; kind: string }>(
    `insert into public.agenda_organizers (name, kind, city, status) values
       ('Muni Eventos', 'municipal', 'chascomus', 'active'),
       ('Privado Eventos', 'private', 'chascomus', 'active'),
       ('Otra Ciudad', 'municipal', 'brandson', 'active')
     returning id, kind, city`,
  );
  // Orden de inserción: municipal chascomus, privado chascomus, municipal brandson.
  orgMunicipal = rows[0].id;
  orgPrivate = rows[1].id;
  orgOtherCity = rows[2].id;

  for (const [userId, orgId] of [
    [EDITOR_MUNI, orgMunicipal],
    [EDITOR_PRIV, orgPrivate],
    [EDITOR_OTHER, orgOtherCity],
  ] as const) {
    await asUserCommitting(PLATFORM, (c) =>
      c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [userId, orgId]),
    );
  }
});

afterAll(async () => {
  if (!client) return;
  await client.query(
    "delete from public.agenda_editors where user_id = any($1::uuid[])",
    [[EDITOR_MUNI, EDITOR_PRIV, EDITOR_OTHER]],
  );
  await client.query("delete from public.agenda_events where organizer_id = any($1::uuid[])", [
    [orgMunicipal, orgPrivate, orgOtherCity],
  ]);
  await client.query("delete from public.agenda_organizers where id = any($1::uuid[])", [
    [orgMunicipal, orgPrivate, orgOtherCity],
  ]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [PLATFORM, EDITOR_MUNI, EDITOR_PRIV, EDITOR_OTHER, HOTEL_ADMIN],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [PLATFORM, EDITOR_MUNI, EDITOR_PRIV, EDITOR_OTHER, HOTEL_ADMIN],
  ]);
  await client.end();
});

describe("agenda: flujo de publicación (0078)", () => {
  it("municipal publica directo (draft → published)", async () => {
    const id = await createEventWithOccurrence(EDITOR_MUNI, "Fiesta Municipal");
    expect(await eventStatus(id)).toBe("draft");
    await rpc(EDITOR_MUNI, "select public.submit_agenda_event($1::uuid)", [id]);
    expect(await eventStatus(id)).toBe("published");
  });

  it("privado: draft → in_review → approved_unpaid → published", async () => {
    const id = await createEventWithOccurrence(EDITOR_PRIV, "Show Privado");
    await rpc(EDITOR_PRIV, "select public.submit_agenda_event($1::uuid)", [id]);
    expect(await eventStatus(id)).toBe("in_review");

    await rpc(PLATFORM, "select public.approve_agenda_event($1::uuid)", [id]);
    expect(await eventStatus(id)).toBe("approved_unpaid");

    await rpc(PLATFORM, "select public.publish_agenda_event($1::uuid)", [id]);
    expect(await eventStatus(id)).toBe("published");
  });

  it("un editor no ve ni edita eventos de otro organizador", async () => {
    const id = await createEventWithOccurrence(EDITOR_PRIV, "Privado Ajeno");
    const seen = await asUser(EDITOR_MUNI, async (c) => {
      const { rows } = await c.query<{ n: number }>(
        "select count(*)::int as n from public.agenda_events where id = $1",
        [id],
      );
      return rows[0].n;
    });
    expect(seen).toBe(0);

    const code = await expectSqlError(() =>
      rpc(EDITOR_MUNI, "select public.submit_agenda_event($1::uuid)", [id]),
    );
    expect(code).toBe("42501");
  });

  it("rechazo con motivo: el editor corrige y reenvía", async () => {
    const id = await createEventWithOccurrence(EDITOR_PRIV, "Evento Rechazable");
    await rpc(EDITOR_PRIV, "select public.submit_agenda_event($1::uuid)", [id]);
    await rpc(PLATFORM, "select public.reject_agenda_event($1::uuid, $2)", [
      id,
      "Falta la dirección completa",
    ]);
    expect(await eventStatus(id)).toBe("rejected");

    const { rows } = await client.query<{ rejection_reason: string }>(
      "select rejection_reason from public.agenda_events where id = $1",
      [id],
    );
    expect(rows[0].rejection_reason).toBe("Falta la dirección completa");

    await rpc(EDITOR_PRIV, "select public.submit_agenda_event($1::uuid)", [id]);
    expect(await eventStatus(id)).toBe("in_review");
  });

  it("sin fechas no se puede enviar/publicar", async () => {
    const id = await rpc<string>(EDITOR_MUNI, CREATE_EVENT_SQL, EVENT_PARAMS("Sin Fechas"));
    const code = await expectSqlError(() =>
      rpc(EDITOR_MUNI, "select public.submit_agenda_event($1::uuid)", [id]),
    );
    expect(code).toBe("23514");
  });

  it("cambio menor en publicado no re-revisa; cambio mayor sí vuelve a revisión", async () => {
    const id = await createEventWithOccurrence(EDITOR_PRIV, "Privado Publicado");
    await rpc(EDITOR_PRIV, "select public.submit_agenda_event($1::uuid)", [id]);
    await rpc(PLATFORM, "select public.approve_agenda_event($1::uuid)", [id]);
    await rpc(PLATFORM, "select public.publish_agenda_event($1::uuid)", [id]);
    expect(await eventStatus(id)).toBe("published");

    // Menor: link de entradas y redes.
    await rpc(
      EDITOR_PRIV,
      "select public.set_agenda_event_links($1::uuid, $2, $3::jsonb)",
      [id, "https://entradas.example.com", '{"instagram":"https://instagram.com/x"}'],
    );
    expect(await eventStatus(id)).toBe("published");

    // Mayor: título.
    await rpc(
      EDITOR_PRIV,
      `select public.update_agenda_event($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        id, "Privado Publicado Nuevo", "Resumen del evento", "Descripción completa del evento.",
        "musica", "Plaza principal", "Calle 1", null, null, true, null, null, null, null,
      ],
    );
    expect(await eventStatus(id)).toBe("in_review");
  });

  it("máximo 6 fotos por evento", async () => {
    const id = await createEventWithOccurrence(EDITOR_MUNI, "Con Fotos");
    for (let i = 0; i < 6; i++) {
      await rpc(EDITOR_MUNI, "select public.add_agenda_event_image($1::uuid, $2, 'alt', $3) as id", [
        id,
        `org/foto${i}.jpg`,
        i,
      ]);
    }
    const code = await expectSqlError(() =>
      rpc(EDITOR_MUNI, "select public.add_agenda_event_image($1::uuid, $2, 'alt', 6) as id", [
        id,
        "org/foto6.jpg",
      ]),
    );
    expect(code).toBe("23514");
  });

  it("duplicar copia fechas y fotos en un borrador", async () => {
    const original = await createEventWithOccurrence(EDITOR_MUNI, "Original");
    await rpc(EDITOR_MUNI, "select public.add_agenda_event_image($1::uuid, $2, 'alt', 0) as id", [
      original,
      "org/orig.jpg",
    ]);
    const copyId = await rpc<string>(EDITOR_MUNI, "select public.duplicate_agenda_event($1::uuid) as id", [
      original,
    ]);
    expect(await eventStatus(copyId)).toBe("draft");
    const { rows: occ } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.agenda_event_occurrences where event_id = $1",
      [copyId],
    );
    expect(occ[0].n).toBe(1);
    const { rows: imgs } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.agenda_event_images where event_id = $1",
      [copyId],
    );
    expect(imgs[0].n).toBe(1);
  });

  it("público: solo published de ciudades con hotel publicado; otra ciudad no", async () => {
    const muniId = await createEventWithOccurrence(EDITOR_MUNI, "Público Muni");
    await rpc(EDITOR_MUNI, "select public.submit_agenda_event($1::uuid)", [muniId]);

    const otherId = await createEventWithOccurrence(EDITOR_OTHER, "Evento Otra Ciudad");
    await rpc(EDITOR_OTHER, "select public.submit_agenda_event($1::uuid)", [otherId]);

    const draftId = await rpc<string>(EDITOR_MUNI, CREATE_EVENT_SQL, EVENT_PARAMS("Borrador Secreto"));

    const visible = await asAnon(async (c) => {
      const { rows } = await c.query<{ id: string }>(
        "select id from public.agenda_events where id = any($1::uuid[])",
        [[muniId, otherId, draftId]],
      );
      return rows.map((r) => r.id);
    });
    expect(visible).toEqual([muniId]);
  });

  it("el personal del hotel ve publicados de su ciudad, no borradores", async () => {
    const hidden = await asUser(HOTEL_ADMIN, async (c) => {
      const { rows } = await c.query<{ n: number }>(
        "select count(*)::int as n from public.agenda_events where status <> 'published'",
      );
      return rows[0].n;
    });
    expect(hidden).toBe(0);
  });

  it("set_hotel_city normaliza y solo lo hace el admin global", async () => {
    await rpc(PLATFORM, "select public.set_hotel_city($1::uuid, $2)", [hotelId, "  Chascomús "]);
    const { rows } = await client.query<{ city: string }>(
      "select city from public.hotels where id = $1",
      [hotelId],
    );
    expect(rows[0].city).toBe("chascomus");

    const code = await expectSqlError(() =>
      rpc(HOTEL_ADMIN, "select public.set_hotel_city($1::uuid, $2)", [hotelId, "otra"]),
    );
    expect(code).toBe("42501");
  });
});
