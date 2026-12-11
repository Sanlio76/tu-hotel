import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let orgMunicipal: string;
let orgPrivate: string;
let hotelTables: string[];

const PLATFORM = "a1111111-1111-4111-8111-111111111111";
const EDITOR = "a2222222-2222-4222-8222-222222222222";
const EDITOR2 = "a3333333-3333-4333-8333-333333333333";
const HOTEL_ADMIN = "a4444444-4444-4444-8444-444444444444";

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
  await createUser(PLATFORM, "agenda-platform@demo.local", true);
  await createUser(EDITOR, "agenda-editor@demo.local", false);
  await createUser(EDITOR2, "agenda-editor2@demo.local", false);
  await createUser(HOTEL_ADMIN, "agenda-hotel@demo.local", false);

  hotelId = await createHotel(client, "agenda-iso-hotel", "Hotel Agenda ISO");
  await addMember(client, hotelId, HOTEL_ADMIN, "hotel_admin");

  // Datos de hotel que el editor nunca debe leer.
  await client.query(`insert into public.rooms (hotel_id, code) values ($1, 'ISO-101')`, [
    hotelId,
  ]);
  await client.query(
    `insert into public.guests (hotel_id, full_name, email)
     values ($1, 'Huésped ISO', 'iso@demo.local')`,
    [hotelId],
  );
  await client.query(
    `insert into public.shift_notes (hotel_id, body) values ($1, 'Novedad ISO')`,
    [hotelId],
  );

  const { rows: orgRows } = await client.query<{ id: string; kind: string }>(
    `insert into public.agenda_organizers (name, kind, city, status) values
       ('Municipalidad ISO', 'municipal', 'chascomus', 'active'),
       ('Privado ISO', 'private', 'chascomus', 'active')
     returning id, kind`,
  );
  orgMunicipal = orgRows.find((r) => r.kind === "municipal")!.id;
  orgPrivate = orgRows.find((r) => r.kind === "private")!.id;

  await asUserCommitting(PLATFORM, (c) =>
    c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [
      EDITOR,
      orgMunicipal,
    ]),
  );
  await asUserCommitting(PLATFORM, (c) =>
    c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [
      EDITOR2,
      orgPrivate,
    ]),
  );

  const { rows } = await client.query<{ table_name: string }>(
    `select distinct table_name from information_schema.columns
     where table_schema = 'public' and column_name = 'hotel_id'
     order by table_name`,
  );
  hotelTables = rows.map((r) => r.table_name);
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.agenda_editors where user_id = any($1::uuid[])", [
    [EDITOR, EDITOR2],
  ]);
  await client.query("delete from public.agenda_organizers where id = any($1::uuid[])", [
    [orgMunicipal, orgPrivate],
  ]);
  await client.query("delete from public.shift_notes where hotel_id = $1", [hotelId]);
  await client.query("delete from public.guests where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [PLATFORM, EDITOR, EDITOR2, HOTEL_ADMIN],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [PLATFORM, EDITOR, EDITOR2, HOTEL_ADMIN],
  ]);
  await client.end();
});

describe("agenda: aislamiento del editor (0077)", () => {
  it("un editor no lee NINGUNA fila de ninguna tabla de hotel", async () => {
    expect(hotelTables.length).toBeGreaterThan(10);
    const counts = await asUser(EDITOR, async (c) => {
      const out: Record<string, number> = {};
      for (const table of hotelTables) {
        await c.query("savepoint t");
        try {
          // Filas vinculadas a un hotel (hotel_id not null). Las plantillas del
          // sistema (p. ej. roles con hotel_id null) no son datos de ningún hotel.
          const { rows } = await c.query<{ n: number }>(
            `select count(*)::int as n from public.${table} where hotel_id is not null`,
          );
          out[table] = rows[0].n;
          await c.query("release savepoint t");
        } catch {
          // Sin grant para authenticated (p. ej. hotel_domains): también es 0 legible.
          await c.query("rollback to savepoint t");
          out[table] = 0;
        }
      }
      const { rows: hotels } = await c.query<{ n: number }>(
        "select count(*)::int as n from public.hotels",
      );
      out.hotels = hotels[0].n;
      return out;
    });
    for (const [table, n] of Object.entries(counts)) {
      expect(n, `editor lee ${n} filas de ${table}`).toBe(0);
    }
  });

  it("el editor solo ve su organizador y su propio perfil", async () => {
    const seen = await asUser(EDITOR, async (c) => {
      const { rows: orgs } = await c.query<{ id: string }>(
        "select id from public.agenda_organizers",
      );
      const { rows: profiles } = await c.query<{ id: string }>(
        "select id from public.profiles",
      );
      return { orgs: orgs.map((r) => r.id), profiles: profiles.map((r) => r.id) };
    });
    expect(seen.orgs).toEqual([orgMunicipal]);
    expect(seen.profiles).toEqual([EDITOR]);
  });

  it("el contexto de sesión del editor trae agenda_editor y cero hoteles", async () => {
    const ctx = await asUser(EDITOR, async (c) => {
      const r = await c.query<{ get_session_context: Record<string, unknown> }>(
        "select public.get_session_context() as get_session_context",
      );
      return r.rows[0].get_session_context;
    });
    expect(ctx.hotels).toEqual([]);
    expect(ctx.agenda_editor).toEqual({ organizer_id: orgMunicipal, active: true });
    expect(ctx.is_platform_admin).toBe(false);
  });

  it("no se puede dar membresía de hotel a un editor (trigger)", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(PLATFORM, (c) =>
        c.query(
          `insert into public.memberships (hotel_id, user_id, role_id)
           select $1, $2, r.id from public.roles r
           where r.hotel_id = $1 and r.code = 'reception'`,
          [hotelId, EDITOR],
        ),
      ),
    );
    expect(code).toBe("23514");
  });

  it("no se puede hacer editor a un usuario con membresías (RPC y trigger)", async () => {
    const codeRpc = await expectSqlError(() =>
      asUserCommitting(PLATFORM, (c) =>
        c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [
          HOTEL_ADMIN,
          orgPrivate,
        ]),
      ),
    );
    expect(codeRpc).toBe("23514");

    const codeTrigger = await expectSqlError(() =>
      client.query(
        "insert into public.agenda_editors (user_id, organizer_id) values ($1, $2)",
        [HOTEL_ADMIN, orgPrivate],
      ),
    );
    expect(codeTrigger).toBe("23514");
  });

  it("solo el admin global asigna editores", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(HOTEL_ADMIN, (c) =>
        c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [
          EDITOR2,
          orgMunicipal,
        ]),
      ),
    );
    expect(code).toBe("42501");
  });
});
