import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/** Aviso por dólar (0120, D-199, E.132): configuración auditada, nunca cambia precios. */

let client: Client;
let hotelId: string;
let rateId: string;

const ADMIN = "e1111111-1111-4111-8111-111111111111";
const RECEP = "e2222222-2222-4222-8222-222222222222";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [id],
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "usd-admin@demo.local");
  await createUser(RECEP, "usd-recep@demo.local");
  hotelId = await createHotel(client, "usd-hotel", "Hotel Dólar");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  await client.query(
    `insert into public.room_categories (hotel_id, code, name, base_price_cents, max_occupancy)
     values ($1, 'doble', 'Doble', 5000000, 2)`,
    [hotelId],
  );
  rateId = (
    await client.query<{ rate_id: string }>("select rate_id from public.room_categories where hotel_id = $1", [hotelId])
  ).rows[0].rate_id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.end();
});

describe("aviso por dólar (0120)", () => {
  it("valores por defecto: dólar oficial y margen 10 %", async () => {
    const { rows } = await client.query(
      "select usd_rate_kind, usd_alert_margin_percent, usd_manual_cents from public.hotels where id = $1",
      [hotelId],
    );
    expect(rows[0]).toEqual({ usd_rate_kind: "oficial", usd_alert_margin_percent: 10, usd_manual_cents: null });
  });

  it("referencia en dólares por tarifa, sin tocar el precio, auditada", async () => {
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_rate_reference_usd($1, 3000)", [rateId]));
    const { rows } = await client.query("select night_cents, reference_usd_cents from public.rates where id = $1", [rateId]);
    expect(rows[0]).toEqual({ night_cents: 5000000, reference_usd_cents: 3000 });
    const audit = await client.query(
      "select count(*)::int n from public.audit_log where hotel_id = $1 and entity = 'rate' and detail->'after' ? 'reference_usd_cents'",
      [hotelId],
    );
    expect(audit.rows[0].n).toBe(1);
  });

  it("configuración y cotización a mano, con permiso y auditadas", async () => {
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_usd_alert_settings($1, 'bolsa', 15)", [hotelId]),
    );
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_manual_usd_quote($1, 170000)", [hotelId]));
    const { rows } = await client.query(
      "select usd_rate_kind, usd_alert_margin_percent, usd_manual_cents, usd_manual_at is not null as has_at from public.hotels where id = $1",
      [hotelId],
    );
    expect(rows[0]).toEqual({ usd_rate_kind: "bolsa", usd_alert_margin_percent: 15, usd_manual_cents: 170000, has_at: true });

    await asUserCommitting(ADMIN, (c) => c.query("select public.set_manual_usd_quote($1, null)", [hotelId]));
    const cleared = await client.query("select usd_manual_cents, usd_manual_at from public.hotels where id = $1", [hotelId]);
    expect(cleared.rows[0]).toEqual({ usd_manual_cents: null, usd_manual_at: null });

    const audit = await client.query(
      "select count(*)::int n from public.audit_log where hotel_id = $1 and entity in ('usd_alert_settings', 'usd_manual_quote')",
      [hotelId],
    );
    expect(audit.rows[0].n).toBe(3);

    expect(
      await expectSqlError(() =>
        asUserCommitting(ADMIN, (c) => c.query("select public.set_usd_alert_settings($1, 'euro', 10)", [hotelId])),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUserCommitting(RECEP, (c) => c.query("select public.set_manual_usd_quote($1, 100)", [hotelId])),
      ),
    ).toBe("42501");
    expect(
      await expectSqlError(() =>
        asUserCommitting(RECEP, (c) => c.query("select public.set_rate_reference_usd($1, 10)", [rateId])),
      ),
    ).toBe("42501");
  });

  it("las cotizaciones las lee el panel pero no las escribe", async () => {
    await client.query(
      `insert into public.usd_quotes (kind, sell_cents, quoted_at) values ('oficial', 165500, now())
       on conflict (kind) do update set sell_cents = excluded.sell_cents`,
    );
    const seen = await asUser(RECEP, async (c) =>
      (await c.query("select sell_cents from public.usd_quotes where kind = 'oficial'")).rows[0],
    );
    expect(seen).toEqual({ sell_cents: 165500 });
    const code = await expectSqlError(() =>
      asUser(RECEP, (c) => c.query("update public.usd_quotes set sell_cents = 1 where kind = 'oficial'")),
    );
    expect(code).toBe("42501");
  });
});
