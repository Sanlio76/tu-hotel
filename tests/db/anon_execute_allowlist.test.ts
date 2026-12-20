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
