import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";

let client: Client;
let orgId: string;
let org2Id: string;
let eventId: string;

const PLATFORM = "b1111111-1111-4111-8111-111111111111";
const EDITOR = "b2222222-2222-4222-8222-222222222222";
const EDITOR2 = "b3333333-3333-4333-8333-333333333333";

async function createUser(id: string, email: string, platformAdmin = false) {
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
  await createUser(PLATFORM, "agenda-contacts-platform@demo.local", true);
  await createUser(EDITOR, "agenda-contacts-editor@demo.local");
  await createUser(EDITOR2, "agenda-contacts-editor2@demo.local");

  const { rows } = await client.query<{ id: string }>(
    `insert into public.agenda_organizers (name, kind, city, status) values
       ('Privado Contactos', 'private', 'chascomus', 'active'),
       ('Privado Contactos 2', 'private', 'chascomus', 'active')
     returning id`,
  );
  orgId = rows[0].id;
  org2Id = rows[1].id;
  await asUserCommitting(PLATFORM, (c) =>
    c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [EDITOR, orgId]),
  );
  await asUserCommitting(PLATFORM, (c) =>
    c.query("select public.set_agenda_editor($1::uuid, $2::uuid, true)", [EDITOR2, org2Id]),
  );

  eventId = (
    await client.query<{ id: string }>(
      `insert into public.agenda_events (organizer_id, city, title, summary, description, category, venue_name, status)
       values ($1, 'chascomus', 'Evento Contactos', 'Resumen', 'Descripción completa.', 'musica', 'Plaza', 'draft')
       returning id`,
      [orgId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.agenda_events where organizer_id = any($1::uuid[])", [
    [orgId, org2Id],
  ]);
  await client.query("delete from public.agenda_editors where user_id = any($1::uuid[])", [
    [EDITOR, EDITOR2],
  ]);
  await client.query("delete from public.agenda_organizers where id = any($1::uuid[])", [
    [orgId, org2Id],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [PLATFORM, EDITOR, EDITOR2],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [PLATFORM, EDITOR, EDITOR2],
  ]);
  await client.end();
});

describe("contactos y video del evento (0095)", () => {
  it("rechaza ticket_url no http/https y redes no http", async () => {
    const codeTicket = await expectSqlError(() =>
      client.query("update public.agenda_events set ticket_url = 'javascript:alert(1)' where id = $1", [
        eventId,
      ]),
    );
    expect(codeTicket).toBe("23514");

    const codeSocial = await expectSqlError(() =>
      client.query(
        "update public.agenda_events set social_links = '{\"instagram\":\"ftp://x\"}'::jsonb where id = $1",
        [eventId],
      ),
    );
    expect(codeSocial).toBe("23514");
  });

  it("el video solo puede ser YouTube, Vimeo o archivo del bucket", async () => {
    const codeEvil = await expectSqlError(() =>
      client.query("update public.agenda_events set video_url = 'https://evil.example/v.mp4' where id = $1", [
        eventId,
      ]),
    );
    expect(codeEvil).toBe("23514");

    await client.query(
      "update public.agenda_events set video_url = 'https://www.youtube.com/watch?v=abc1234567' where id = $1",
      [eventId],
    );
    await client.query(
      "update public.agenda_events set kiosk_video_url = 'https://player.vimeo.com/video/12345678' where id = $1",
      [eventId],
    );
    await client.query(
      "update public.agenda_events set video_url = 'https://xyz.supabase.co/storage/v1/object/public/agenda/org/videos/a.mp4' where id = $1",
      [eventId],
    );
  });

  it("formatos de contacto inválidos se rechazan; los válidos se guardan con RPC", async () => {
    const codeWa = await expectSqlError(() =>
      asUserCommitting(EDITOR, (c) =>
        c.query(
          "select public.update_agenda_event_contacts($1::uuid, 'Prod', 'whatsapp!', null, null, true, false, false)",
          [eventId],
        ),
      ),
    );
    expect(codeWa).toBe("23514");

    const codeMail = await expectSqlError(() =>
      asUserCommitting(EDITOR, (c) =>
        c.query(
          "select public.update_agenda_event_contacts($1::uuid, 'Prod', null, null, 'no-es-email', false, false, true)",
          [eventId],
        ),
      ),
    );
    expect(codeMail).toBe("23514");

    await asUserCommitting(EDITOR, (c) =>
      c.query(
        "select public.update_agenda_event_contacts($1::uuid, 'Producción X', '+5492215551234', '221 555-1234', 'eventos@example.com', true, true, false)",
        [eventId],
      ),
    );
    const { rows } = await client.query<{
      contact_whatsapp: string;
      show_whatsapp: boolean;
      show_email: boolean;
    }>(
      "select contact_whatsapp, show_whatsapp, show_email from public.agenda_events where id = $1",
      [eventId],
    );
    expect(rows[0].contact_whatsapp).toBe("+5492215551234");
    expect(rows[0].show_whatsapp).toBe(true);
    expect(rows[0].show_email).toBe(false);
  });

  it("un editor ajeno no puede tocar los contactos", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(EDITOR2, (c) =>
        c.query(
          "select public.update_agenda_event_contacts($1::uuid, 'Otro', null, null, null, false, false, false)",
          [eventId],
        ),
      ),
    );
    expect(code).toBe("42501");
  });

  it("pos_payment_accounts ya no tiene columnas de secreto en texto plano (0096)", async () => {
    const { rows } = await client.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'pos_payment_accounts'`,
    );
    const cols = rows.map((r) => r.column_name);
    expect(cols).not.toContain("access_token");
    expect(cols).not.toContain("webhook_secret");
    expect(cols).toContain("access_token_secret_id");
  });
});
