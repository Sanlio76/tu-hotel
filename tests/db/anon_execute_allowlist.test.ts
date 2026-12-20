import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { superuserClient } from "./helpers";
import { createHotel } from "./fixtures";

/**
 * Etapa 1 del cierre de anon (0151): solo funciones. Este archivo es el guard
 * permanente: enumera las funciones propias (owner postgres) con EXECUTE para
 * anon/PUBLIC y falla si aparece una no declarada en la allowlist. Además
 * verifica como rol anon que los flujos públicos siguen andando y que las
 * funciones cerradas devuelven permiso denegado.
 */

let client: Client;
let hotelId: string;

const TOKEN = "88000040-0040-4800-8800-000000000040";
const BOOKING = "88000041-0041-4800-8800-000000000041";
const GUEST = "88000042-0042-4800-8800-000000000042";

// Únicas funciones propias que anon puede ejecutar (públicas por diseño).
const ALLOWLIST = new Set([
  "agenda_city_has_published_hotel",
  "category_availability",
  "create_one_time_charge_code",
  "create_portal_companion",
  "guest_portal_info",
  "guest_portal_info_companion",
  "guest_renew_charge_pin",
  "hotel_blocks",
  "hotel_onboarding_pending",
  "list_one_time_charge_codes",
  "list_portal_companions",
  "public_category_occupancy",
  "public_category_prices",
  "public_category_quote",
  "public_category_quotes",
  "resolve_hotel_slug_by_domain",
  "reveal_stay_pin",
  "revoke_one_time_charge_code",
  "revoke_portal_companion",
  "stay_pin_pending",
  "submit_web_checkin",
  "trusted_ip_from_headers",
  "web_booking_code",
  "web_checkin_info",
]);

/** Ejecuta como rol anon (sin sub de sesión), con rollback al final. */
async function asAnon<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = await superuserClient();
  try {
    await c.query("begin");
    await c.query("set local role anon");
    return await fn(c);
  } finally {
    await c.query("rollback").catch(() => undefined);
    await c.end();
  }
}

async function expectFunctionPermissionDenied(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    const err = error as { code?: string; message?: string };
    expect(err.code).toBe("42501");
    expect(err.message ?? "").toContain("permission denied for function");
    return;
  }
  throw new Error("Se esperaba permiso denegado para la función y no ocurrió.");
}

beforeAll(async () => {
  client = await superuserClient();
  hotelId = await createHotel(client, "anon-guard-qa", "Hotel Guard");
  await client.query("update public.hotels set published = true where id = $1", [hotelId]);
  await client.query(
    `insert into auth.users (id, email) values ($1, 'anon-guard@demo.local') on conflict (id) do nothing`,
    [GUEST],
  );
  await client.query(
    `insert into public.guests (id, hotel_id, full_name) values ($1, $2, 'Huésped Guard') on conflict (id) do nothing`,
    [GUEST, hotelId],
  );
  await client.query(
    `insert into public.bookings (id, hotel_id, code, guest_id, check_in, check_out, adults, children, status, total_cents, checkin_token)
     values ($1, $2, 'QA-ANON-1', $3, '2027-03-01', '2027-03-03', 1, 0, 'checked_in', 100000, $4)`,
    [BOOKING, hotelId, GUEST, TOKEN],
  );
  const { rows: cat } = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code) values ($1, 'Guard Doble', 'guard-doble') returning id`,
    [hotelId],
  );
  await client.query(
    `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '101')`,
    [hotelId, cat[0].id],
  );
  await client.query(
    `insert into public.website_content (hotel_id) values ($1) on conflict (hotel_id) do nothing`,
    [hotelId],
  );
  await client.query(
    `insert into public.hotel_domains (hotel_id, domain, kind, verified)
     values ($1, 'guard-anon.example.com', 'custom', true) on conflict (domain) do nothing`,
    [hotelId],
  );
  // En el remoto anon tiene SELECT por los default privileges de Supabase;
  // la base efímera local no los trae (la 0151 no toca tablas).
  await client.query("grant select on public.hotel_domains to anon");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.bookings where id = $1", [BOOKING]);
  await client.query("delete from public.guests where id = $1", [GUEST]);
  await client.query("delete from auth.users where id = $1", [GUEST]);
  await client.end();
});

describe("guard de EXECUTE para anon (0151)", () => {
  it("el conjunto con EXECUTE anon/PUBLIC es exactamente la allowlist declarada", async () => {
    const { rows } = await client.query<{ proname: string }>(`
      select distinct p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      left join aclexplode(p.proacl) a on a.privilege_type = 'EXECUTE'
      where n.nspname = 'public'
        and pg_get_userbyid(p.proowner) = 'postgres'
        and not exists (
          select 1 from pg_depend d
          where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
        )
        and (a.grantee = 0 or a.grantee = 'anon'::regrole)
      order by p.proname`);
    const actual = new Set(rows.map((r) => r.proname));
    expect(actual).toEqual(ALLOWLIST);
  });
});

describe("anon: flujos públicos permitidos (siguen funcionando)", () => {
  it("guest_portal_info con token válido devuelve ok", async () => {
    const info = await asAnon(async (c) => {
      const { rows } = await c.query<{ info: { ok?: boolean } }>(
        "select public.guest_portal_info($1) as info",
        [TOKEN],
      );
      return rows[0].info;
    });
    expect(info?.ok).toBe(true);
  });

  it("web_checkin_info y el acompañante con token inválido no dan permiso denegado", async () => {
    const web = await asAnon(async (c) => {
      const { rows } = await c.query<{ info: { ok?: boolean } }>(
        "select public.web_checkin_info($1) as info",
        [TOKEN],
      );
      return rows[0].info;
    });
    expect(web?.ok).toBe(true);

    const companion = await asAnon(async (c) => {
      const { rows } = await c.query<{ info: { ok?: boolean } }>(
        "select public.guest_portal_info_companion('token-inexistente-qa') as info",
      );
      return rows[0].info;
    });
    expect(companion?.ok).not.toBe(true);
  });

  it("submit_web_checkin con token inválido responde el error de negocio, no de permisos", async () => {
    await expect(
      asAnon((c) =>
        c.query("select public.submit_web_checkin($1, '[]'::jsonb)", [
          "99000040-0040-4800-9900-000000000040",
        ]),
      ),
    ).rejects.toMatchObject({ code: "P0002" });
  });

  it("public_category_quote/prices se pueden ejecutar como anon", async () => {
    await asAnon(async (c) => {
      const quote = await c.query(
        "select public.public_category_quote($1, $2, '2027-03-01', '2027-03-02', 2, '{}')",
        [hotelId, "88000050-0050-4800-8800-000000000050"],
      );
      expect(Array.isArray(quote.rows)).toBe(true);
      const prices = await c.query("select public.public_category_prices($1)", [hotelId]);
      expect(Array.isArray(prices.rows)).toBe(true);
    });
  });
});

describe("anon: funciones cerradas devuelven permiso denegado", () => {
  it("reporte de cobros, saldo, limpieza, publicación y contexto de sesión", async () => {
    await expectFunctionPermissionDenied(() =>
      asAnon((c) =>
        c.query("select revenue_cents, collected_cents from public.revenue_report($1, '2027-03-01', '2027-03-02')", [
          hotelId,
        ]),
      ),
    );
    await expectFunctionPermissionDenied(() =>
      asAnon((c) => c.query("select public.booking_balance($1)", [BOOKING])),
    );
    await expectFunctionPermissionDenied(() =>
      asAnon((c) => c.query("select public.set_room_clean_status($1, 'dirty')", [BOOKING])),
    );
    await expectFunctionPermissionDenied(() =>
      asAnon((c) => c.query("select public.publish_website_content($1)", [hotelId])),
    );
    await expectFunctionPermissionDenied(() =>
      asAnon((c) => c.query("select public.get_session_context()")),
    );
    await expectFunctionPermissionDenied(() =>
      asAnon((c) => c.query("select public.expire_pending_bookings_for_hotel($1)", [hotelId])),
    );
  });
});

describe("anon: lecturas públicas tras 0151 (mismo resultado que sin el cierre)", () => {
  it("SELECT anon sobre hotels/categorías/habitaciones/contenido/dominios devuelve las filas publicadas", async () => {
    const checks: Array<{ tabla: string; sql: string }> = [
      { tabla: "hotels", sql: `select count(*)::int as n from public.hotels where id = '${hotelId}'` },
      { tabla: "room_categories", sql: `select count(*)::int as n from public.room_categories where hotel_id = '${hotelId}'` },
      { tabla: "rooms", sql: `select count(*)::int as n from public.rooms where hotel_id = '${hotelId}'` },
      { tabla: "website_content", sql: `select count(*)::int as n from public.website_content where hotel_id = '${hotelId}'` },
      { tabla: "hotel_domains", sql: `select count(*)::int as n from public.hotel_domains where hotel_id = '${hotelId}'` },
    ];
    for (const { tabla, sql } of checks) {
      const viaSuper = await client.query<{ n: number }>(sql);
      const viaAnon = await asAnon(async (c) => {
        const { rows } = await c.query<{ n: number }>(sql);
        return rows[0].n;
      });
      expect(viaAnon, tabla).toBe(viaSuper.rows[0].n);
      expect(viaAnon, tabla).toBeGreaterThanOrEqual(1);
    }
  });

  it("SELECT anon sobre agenda publicada no da error y solo devuelve publicados", async () => {
    const events = await asAnon(async (c) => {
      const { rows } = await c.query<{ status: string }>(
        "select status from public.agenda_events limit 20",
      );
      return rows;
    });
    expect(events.every((r) => r.status === "published")).toBe(true);
    for (const tabla of ["agenda_event_occurrences", "agenda_event_images", "agenda_featured"]) {
      await asAnon((c) => c.query(`select count(*)::int as n from public.${tabla}`));
    }
  });
});

describe("grants conservados en las funciones cerradas (0151)", () => {
  const CLOSED = [
    "adr_report", "agenda_organizer_id", "agenda_user_member_city", "agenda_validate_event_links",
    "arrivals_departures", "assert_report_range", "audit_membership_change", "audit_role_change",
    "block_audit_mutation", "block_payment_mutation", "booking_balance", "current_agenda_pricing",
    "expire_pending_bookings_for_hotel", "get_session_context", "guard_agenda_editor_exclusion",
    "guard_guest_pin_renewal_columns", "guard_payment_reversal", "guard_pos_sale_point",
    "has_permission", "is_agenda_editor", "is_hotel_member", "is_platform_admin",
    "normalize_agenda_city", "normalize_last_name", "notify_web_booking", "occupancy_report",
    "pos_sales_qr_pending", "publish_website_content", "revenue_report", "rls_auto_enable",
    "room_occupancy", "set_category_stay_rules", "set_hotel_billing", "set_hotel_stay_rules",
    "set_membership_status", "set_room_clean_status", "set_site_published", "set_updated_at",
    "sync_membership_primary_role", "user_can_sell_at_point", "website_to_blocks",
  ];

  it("authenticated y service_role conservan EXECUTE; anon y PUBLIC no (en las que existen acá)", async () => {
    const { rows } = await client.query<{ proname: string; grantees: string }>(`
      select p.proname,
             string_agg(distinct case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end, ',') as grantees
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      left join aclexplode(p.proacl) a on a.privilege_type = 'EXECUTE'
      where n.nspname = 'public' and p.proname = any($1::text[])
      group by p.proname
      order by p.proname`, [CLOSED]);
    // rls_auto_enable solo existe en el remoto; acá puede no estar.
    const presentes = rows.map((r) => r.proname);
    expect(presentes.length).toBeGreaterThanOrEqual(40);
    for (const r of rows) {
      const g = new Set((r.grantees ?? "").split(",").filter(Boolean));
      expect(g.has("authenticated"), r.proname).toBe(true);
      expect(g.has("service_role"), r.proname).toBe(true);
      expect(g.has("anon"), r.proname).toBe(false);
      expect(g.has("PUBLIC"), r.proname).toBe(false);
    }
  });
});
