import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";

let client: Client;
let orgMunicipal: string;

const PLATFORM = "b9151111-1111-4111-8111-111111111111";
const EDITOR = "b9152222-2222-4222-8222-222222222222";

async function createUser(id: string, email: string, platformAdmin: boolean) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario', $2)
     on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
    [id, platformAdmin],
  );
}

const CREATE_SQL = `select public.create_agenda_event($1,$2,$3,'otro',$4,null,null,null,true,null,null,'{}'::jsonb,null,null,null) as id`;
const UPDATE_SQL = `select public.update_agenda_event($1::uuid,$2,$3,$4,'otro',$5,null,null,null,true,null,null,null,null)`;

async function createDraft(title: string): Promise<string> {
  const r = await asUserCommitting(EDITOR, (c) => c.query<{ id: string }>(CREATE_SQL, [title, "", "", ""]));
  return r.rows[0].id;
}

async function addDate(id: string) {
  await asUserCommitting(EDITOR, (c) =>
    c.query("select public.add_agenda_occurrence($1::uuid, '2099-02-10T20:00:00Z', '2099-02-10T23:00:00Z', null)", [
      id,
    ]),
  );
}

async function status(id: string): Promise<string> {
  return (await client.query<{ status: string }>("select status from public.agenda_events where id = $1", [id]))
    .rows[0].status;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "agenda-drafts-platform@demo.local", true);
  await createUser(EDITOR, "agenda-drafts-editor@demo.local", false);
  orgMunicipal = (
    await client.query<{ id: string }>(
      `insert into public.agenda_organizers (name, kind, city, status)
       values ('Muni Borradores', 'municipal', 'borradores', 'active') returning id`,
    )
  ).rows[0].id;
  await asUserCommitting(PLATFORM, (c) =>
    c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [EDITOR, orgMunicipal]),
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.agenda_editors where user_id = $1", [EDITOR]);
  await client.query("delete from public.agenda_events where organizer_id = $1", [orgMunicipal]);
  await client.query("delete from public.agenda_organizers where id = $1", [orgMunicipal]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[PLATFORM, EDITOR]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[PLATFORM, EDITOR]]);
  await client.end();
});

describe("agenda: borradores incompletos (0115)", () => {
  it("crea un borrador solo con el título y lo guarda a medio completar", async () => {
    const id = await createDraft("Solo título");
    expect(await status(id)).toBe("draft");
    await asUserCommitting(EDITOR, (c) => c.query(UPDATE_SQL, [id, "Solo título", "Resumen", "", ""]));
    const row = (
      await client.query<{ summary: string; venue_name: string }>(
        "select summary, venue_name from public.agenda_events where id = $1",
        [id],
      )
    ).rows[0];
    expect(row).toEqual({ summary: "Resumen", venue_name: "" });
  });

  it("el título sigue siendo obligatorio", async () => {
    expect(
      await expectSqlError(() => asUserCommitting(EDITOR, (c) => c.query(CREATE_SQL, ["", "", "", ""]))),
    ).toBe("23514");
  });

  it("no se envía con datos faltantes y dice qué falta", async () => {
    const id = await createDraft("Incompleto");
    await addDate(id);
    let message = "";
    try {
      await asUserCommitting(EDITOR, (c) => c.query("select public.submit_agenda_event($1::uuid)", [id]));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("Falta completar: Resumen corto, Descripción completa, Lugar");
    expect(await status(id)).toBe("draft");

    await asUserCommitting(EDITOR, (c) =>
      c.query(UPDATE_SQL, [id, "Incompleto", "Resumen", "Descripción", "Plaza"]),
    );
    await asUserCommitting(EDITOR, (c) => c.query("select public.submit_agenda_event($1::uuid)", [id]));
    expect(await status(id)).toBe("published");
  });

  it("un evento publicado no puede quedar con datos vacíos", async () => {
    const id = await createDraft("Publicado");
    await addDate(id);
    await asUserCommitting(EDITOR, (c) => c.query(UPDATE_SQL, [id, "Publicado", "Resumen", "Descripción", "Plaza"]));
    await asUserCommitting(EDITOR, (c) => c.query("select public.submit_agenda_event($1::uuid)", [id]));
    expect(
      await expectSqlError(() =>
        asUserCommitting(EDITOR, (c) => c.query(UPDATE_SQL, [id, "Publicado", "", "Descripción", "Plaza"])),
      ),
    ).toBe("23514");
  });

  it("el detalle de faltantes no se expone por la API", async () => {
    const id = await createDraft("Privado");
    expect(
      await expectSqlError(() =>
        asUserCommitting(EDITOR, (c) => c.query("select public.agenda_event_missing($1::uuid)", [id])),
      ),
    ).toBe("42501");
  });
});
