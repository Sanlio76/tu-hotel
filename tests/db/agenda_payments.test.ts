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
let approvedEventId: string;
let publishedEventId: string;

const PLATFORM = "d1111111-1111-4111-8111-111111111111";
const EDITOR = "d2222222-2222-4222-8222-222222222222";
const EDITOR2 = "d3333333-3333-4333-8333-333333333333";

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

async function makeEvent(title: string, status: string, organizerId: string) {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.agenda_events (organizer_id, city, title, summary, description, category, venue_name, status)
     values ($1, 'chascomus', $2, 'Resumen', 'Descripción completa.', 'musica', 'Plaza', $3)
     returning id`,
    [organizerId, title, status],
  );
  return rows[0].id;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "agenda-pay-platform@demo.local", true);
  await createUser(EDITOR, "agenda-pay-editor@demo.local", false);
  await createUser(EDITOR2, "agenda-pay-editor2@demo.local", false);

  const { rows } = await client.query<{ id: string }>(
    `insert into public.agenda_organizers (name, kind, city, status) values
       ('Privado Pagos', 'private', 'chascomus', 'active'),
       ('Privado Pagos 2', 'private', 'chascomus', 'active')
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

  approvedEventId = await makeEvent("Aprobado Para Pagar", "approved_unpaid", orgId);
  publishedEventId = await makeEvent("Publicado Para Destacar", "published", orgId);

  await rpcAs(PLATFORM, "select public.set_agenda_pricing(150000, 20000)", []);
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.agenda_events where organizer_id = any($1::uuid[])", [
    [orgId, org2Id],
  ]);
  await client.query("delete from public.agenda_pricing where created_by = $1", [PLATFORM]);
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

describe("agenda: pagos de anunciantes (0080)", () => {
  it("solo el admin global cambia precios; la orden copia el monto vigente", async () => {
    const code = await expectSqlError(() =>
      rpcAs(EDITOR, "select public.set_agenda_pricing(1, 1)", []),
    );
    expect(code).toBe("42501");

    const orderId = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'publication') as id",
      [approvedEventId],
    );
    const { rows } = await client.query<{ amount_cents: number; status: string }>(
      "select amount_cents, status from public.agenda_orders where id = $1",
      [orderId],
    );
    expect(rows[0].amount_cents).toBe(150000);
    expect(rows[0].status).toBe("pending");
  });

  it("crear dos veces la orden de publicación reutiliza la pendiente", async () => {
    const first = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'publication') as id",
      [approvedEventId],
    );
    const second = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'publication') as id",
      [approvedEventId],
    );
    expect(second).toBe(first);
  });

  it("un editor ajeno no puede crear órdenes de otro organizador", async () => {
    const code = await expectSqlError(() =>
      rpcAs(EDITOR2, "select public.create_agenda_order($1::uuid, 'publication') as id", [
        approvedEventId,
      ]),
    );
    expect(code).toBe("42501");
  });

  it("confirmar con monto distinto falla; con el exacto publica (idempotente)", async () => {
    const orderId = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'publication') as id",
      [approvedEventId],
    );

    // La confirmación corre como service_role (superuser en el harness).
    const wrongCode = await expectSqlError(() =>
      client.query("select public.confirm_agenda_payment($1::uuid, 'pay-1', 1)", [
        orderId,
      ]),
    );
    expect(wrongCode).toBe("23514");

    await client.query(
      "select public.confirm_agenda_payment($1::uuid, 'pay-1', 150000)",
      [orderId],
    );
    const { rows: ev } = await client.query<{ status: string }>(
      "select status from public.agenda_events where id = $1",
      [approvedEventId],
    );
    expect(ev[0].status).toBe("published");

    // Doble confirmación: mismo efecto, sin error.
    await client.query(
      "select public.confirm_agenda_payment($1::uuid, 'pay-1', 150000)",
      [orderId],
    );
    const { rows: ord } = await client.query<{ status: string; mp_payment_id: string }>(
      "select status, mp_payment_id from public.agenda_orders where id = $1",
      [orderId],
    );
    expect(ord[0].status).toBe("paid");
    expect(ord[0].mp_payment_id).toBe("pay-1");
  });

  it("un editor común no puede confirmar pagos (solo service_role/admin)", async () => {
    const featOrder = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'featured', '2099-02-01'::date, '2099-02-03'::date) as id",
      [publishedEventId],
    );
    const code = await expectSqlError(() =>
      rpcAs(EDITOR, "select public.confirm_agenda_payment($1::uuid, 'pay-x', 60000)", [
        featOrder,
      ]),
    );
    expect(code).toBe("42501");
  });

  it("destacado: monto por día y fila en agenda_featured al confirmar", async () => {
    const orderId = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'featured', '2099-02-01'::date, '2099-02-03'::date) as id",
      [publishedEventId],
    );
    const { rows } = await client.query<{ amount_cents: number }>(
      "select amount_cents from public.agenda_orders where id = $1",
      [orderId],
    );
    expect(rows[0].amount_cents).toBe(60000); // 3 días × $200

    await client.query(
      "select public.confirm_agenda_payment($1::uuid, 'pay-feat', 60000)",
      [orderId],
    );
    const { rows: feat } = await client.query<{ n: number }>(
      "select count(*)::int as n from public.agenda_featured where event_id = $1",
      [publishedEventId],
    );
    expect(feat[0].n).toBe(1);
  });

  it("las órdenes vencen a las 48 h y el evento queda approved_unpaid", async () => {
    const otherApproved = await makeEvent("Aprobado Que Vence", "approved_unpaid", orgId);
    const orderId = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'publication') as id",
      [otherApproved],
    );
    await client.query(
      "update public.agenda_orders set expires_at = now() - interval '1 hour' where id = $1",
      [orderId],
    );
    await asUserCommitting(EDITOR, (c) => c.query("select public.expire_agenda_orders()"));
    const { rows } = await client.query<{ status: string }>(
      "select status from public.agenda_orders where id = $1",
      [orderId],
    );
    expect(rows[0].status).toBe("expired");
    const { rows: ev } = await client.query<{ status: string }>(
      "select status from public.agenda_events where id = $1",
      [otherApproved],
    );
    expect(ev[0].status).toBe("approved_unpaid");
    await client.query("delete from public.agenda_events where id = $1", [otherApproved]);
  });

  it("el N° de factura externa solo lo carga el admin global", async () => {
    const orderId = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'featured', '2099-03-01'::date, '2099-03-01'::date) as id",
      [publishedEventId],
    );
    const code = await expectSqlError(() =>
      rpcAs(EDITOR, "select public.set_agenda_order_invoice($1::uuid, 'A-0001-1')", [orderId]),
    );
    expect(code).toBe("42501");

    await rpcAs(PLATFORM, "select public.set_agenda_order_invoice($1::uuid, 'A-0001-1')", [
      orderId,
    ]);
    const { rows } = await client.query<{ invoice_number: string }>(
      "select invoice_number from public.agenda_orders where id = $1",
      [orderId],
    );
    expect(rows[0].invoice_number).toBe("A-0001-1");
  });

  it("el admin global crea un evento para un organizador; un editor no (0086)", async () => {
    const createdId = await rpcAs<string>(
      PLATFORM,
      `select public.create_agenda_event_for_organizer($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16) as id`,
      [
        orgId, "Creado Por Admin", "Resumen admin", "Descripción admin.", "musica",
        "Plaza", "Calle 1", null, null, true, null, null, "{}", null, null, null,
      ],
    );
    const { rows } = await client.query<{ status: string; city: string }>(
      "select status, city from public.agenda_events where id = $1",
      [createdId],
    );
    expect(rows[0].status).toBe("draft");
    expect(rows[0].city).toBe("chascomus");
    await client.query("delete from public.agenda_events where id = $1", [createdId]);

    const code = await expectSqlError(() =>
      rpcAs(
        EDITOR,
        `select public.create_agenda_event_for_organizer($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16) as id`,
        [
          orgId, "No Debería", "Resumen", "Descripción.", "musica", "Plaza", null,
          null, null, true, null, null, "{}", null, null, null,
        ],
      ),
    );
    expect(code).toBe("42501");
  });

  it("cambiar el precio no pisa el monto de una orden ya creada", async () => {
    const before = await rpcAs<string>(
      EDITOR,
      "select public.create_agenda_order($1::uuid, 'featured', '2099-04-01'::date, '2099-04-01'::date) as id",
      [publishedEventId],
    );
    await rpcAs(PLATFORM, "select public.set_agenda_pricing(999999, 20000)", []);
    const { rows } = await client.query<{ amount_cents: number }>(
      "select amount_cents from public.agenda_orders where id = $1",
      [before],
    );
    expect(rows[0].amount_cents).toBe(20000);
    // Restaurar el precio base del resto de la suite.
    await rpcAs(PLATFORM, "select public.set_agenda_pricing(150000, 20000)", []);
  });

  it("diseño de pantalla: layout/acento menores quedan published; cambiar el video vuelve a revisión (0088)", async () => {
    await rpcAs(
      EDITOR,
      "select public.update_agenda_event_kiosk($1::uuid, 'fondo_completo', 'overlay', 'org/bg.jpg', 'org/logo.png', null, '#7C3AED')",
      [publishedEventId],
    );
    let { rows } = await client.query<{ status: string; kiosk_layout: string }>(
      "select status, kiosk_layout from public.agenda_events where id = $1",
      [publishedEventId],
    );
    expect(rows[0].status).toBe("published");
    expect(rows[0].kiosk_layout).toBe("fondo_completo");

    // Editor ajeno no puede tocar el diseño.
    const code = await expectSqlError(() =>
      rpcAs(
        EDITOR2,
        "select public.update_agenda_event_kiosk($1::uuid, 'centrado', 'hidden', null, null, null, null)",
        [publishedEventId],
      ),
    );
    expect(code).toBe("42501");

    // Cambiar el video de un privado publicado -> in_review.
    await rpcAs(
      EDITOR,
      "select public.update_agenda_event_kiosk($1::uuid, 'fondo_completo', 'overlay', 'org/bg.jpg', 'org/logo.png', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', '#7C3AED')",
      [publishedEventId],
    );
    ({ rows } = await client.query<{ status: string; kiosk_layout: string }>(
      "select status from public.agenda_events where id = $1",
      [publishedEventId],
    ));
    expect(rows[0].status).toBe("in_review");
  });
});
