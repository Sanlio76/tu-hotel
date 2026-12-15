import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asAnon,
  asAnonCommitting,
  asServiceCommitting,
  asUser,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let catId: string;
let roomId: string;

const ADMIN = "b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1";
const RECEPTION = "d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4";

async function createUser(id: string, email: string) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [id],
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "portal-admin@demo.local");
  await createUser(RECEPTION, "portal-reception@demo.local");
  hotelId = await createHotel(client, "portal-a", "Hotel Portal A");
  await client.query(
    "update public.hotels set published = true, timezone = 'UTC' where id = $1",
    [hotelId],
  );
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEPTION, "reception");

  catId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code, base_price_cents)
       values ($1, 'Doble', 'doble', 50000) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  roomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '101') returning id`,
      [hotelId, catId],
    )
  ).rows[0].id;

  // Configuración portal + seña 30% (mínimo $100 = 10000 centavos).
  await asUserCommitting(ADMIN, async (c) => {
    await c.query("select public.set_hotel_guest_portal_config($1::uuid, 'HotelWifi', 'clave123', 'Portón gris al fondo', 'https://reviews.example.com/h')", [
      hotelId,
    ]);
    await c.query("select public.set_hotel_deposit_config($1::uuid, 30, 10000)", [hotelId]);
  });
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_charges where hotel_id = $1", [hotelId]);
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  // bookings/guests/payments quedan: los pagos son inmutables y la base es efímera.
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_categories where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEPTION]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEPTION]]);
  await client.end();
});

type PortalInfo = {
  ok: boolean;
  hotel?: {
    wifi_ssid?: string | null;
    wifi_password?: string | null;
    guest_portal_layout?: { v?: number; pages?: Array<{ name_es?: string }> } | null;
  };
  booking?: {
    code?: string;
    balance_cents?: number;
    deposit_cents?: number | null;
    has_charge_pin?: boolean;
  };
  charges?: Array<{ description: string }>;
};

async function portal(token: string): Promise<PortalInfo> {
  return asAnon(async (c) => {
    const r = await c.query<{ guest_portal_info: PortalInfo }>(
      "select public.guest_portal_info($1::uuid) as guest_portal_info",
      [token],
    );
    return r.rows[0].guest_portal_info;
  });
}

describe("portal del huésped + seña (0075)", () => {
  it("la reserva web guarda la seña esperada (30% del total)", async () => {
    const bookingId = await asServiceCommitting(async (c) => {
      const r = await c.query<{ id: string }>(
        `select public.create_web_booking_server(
           $1::uuid, '2027-03-01'::date, '2027-03-03'::date, $2::uuid, 1,
           'Huésped Portal', 'portal@demo.local', '', null
         ) as id`,
        [hotelId, catId],
      );
      return r.rows[0].id;
    });

    const { rows } = await client.query<{
      total_cents: number;
      deposit_cents: number;
      status: string;
      checkin_token: string;
    }>(
      "select total_cents, deposit_cents, status, checkin_token from public.bookings where id = $1",
      [bookingId],
    );
    expect(rows[0].total_cents).toBe(100000);
    expect(rows[0].deposit_cents).toBe(30000);

    // Portal antes de la estadía: sin wifi (todavía no es el día de entrada).
    const info = await portal(rows[0].checkin_token);
    expect(info.ok).toBe(true);
    expect(info.hotel?.wifi_ssid ?? null).toBeNull();
    expect(info.hotel?.wifi_password ?? null).toBeNull();

    // Pago manipulado (menos que la seña): rechazado.
    const underpaid = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.confirm_web_payment($1::uuid, 10000, 'mp-test-1')", [
          bookingId,
        ]),
      ),
    );
    expect(underpaid).toBe("23514");

    // Pago exacto de la seña: confirma y el resto queda como saldo.
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.confirm_web_payment($1::uuid, 30000, 'mp-test-2')", [
        bookingId,
      ]),
    );
    const after = await asUser(ADMIN, async (c) => {
      const r = await c.query<{ status: string; balance: number }>(
        `select status, public.booking_balance($1::uuid) as balance from public.bookings where id = $1`,
        [bookingId],
      );
      return r.rows[0];
    });
    expect(after.status).toBe("confirmed");
    expect(Number(after.balance)).toBe(70000);

    // El pago en el hotel cancela el saldo: balance 0.
    await asUserCommitting(ADMIN, async (c) => {
      await c.query(
        `insert into public.payments (hotel_id, booking_id, amount_cents, method, type, created_by)
         values ($1, $2, 70000, 'cash', 'partial', $3)`,
        [hotelId, bookingId, ADMIN],
      );
    });
    const finalBalance = await asUser(ADMIN, async (c) => {
      const r = await c.query<{ balance: number }>(
        "select public.booking_balance($1::uuid) as balance",
        [bookingId],
      );
      return r.rows[0];
    });
    expect(Number(finalBalance.balance)).toBe(0);
  });

  it("durante la estadía el portal muestra wifi y consumos; vencido a los 7 días da 404 lógico", async () => {
    const { rows } = await client.query<{ token: string; id: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       select $1, 'PORTAL-1', g.id,
              (now() at time zone 'UTC')::date,
              (now() at time zone 'UTC')::date + 2,
              'checked_in', 50000
       from public.guests g
       where g.hotel_id = $1 and g.email = 'portal@demo.local'
       returning id, checkin_token as token`,
      [hotelId],
    );
    const bookingId = rows[0].id;
    const token = rows[0].token;
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, price_cents, status)
       values ($1, $2, $3, (now() at time zone 'UTC')::date, (now() at time zone 'UTC')::date + 2, 50000, 'confirmed')`,
      [bookingId, hotelId, roomId],
    );
    await client.query(
      `insert into public.booking_charges (hotel_id, booking_id, source, description, amount_cents, created_by)
       values ($1, $2, 'manual', 'Lavandería', 5000, $3)`,
      [hotelId, bookingId, ADMIN],
    );

    const during = await portal(token);
    expect(during.ok).toBe(true);
    expect(during.hotel?.wifi_ssid).toBe("HotelWifi");
    expect(during.hotel?.wifi_password).toBe("clave123");
    expect(during.booking?.balance_cents).toBe(55000);
    expect(during.charges?.map((c) => c.description)).toEqual(["Lavandería"]);

    // Vencido: check-out hace más de 7 días.
    const { rows: expiredRows } = await client.query<{ token: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       select $1, 'PORTAL-OLD', g.id,
              (now() at time zone 'UTC')::date - 12,
              (now() at time zone 'UTC')::date - 10,
              'checked_out', 50000
       from public.guests g
       where g.hotel_id = $1 and g.email = 'portal@demo.local'
       returning checkin_token as token`,
      [hotelId],
    );
    const expired = await portal(expiredRows[0].token);
    expect(expired.ok).toBe(false);
  });

  it("contenido del portal (0129): settings.manage guarda, sin permiso no, y audita sin el texto", async () => {
    const sinPermiso = await expectSqlError(() =>
      asUserCommitting(RECEPTION, (c) =>
        c.query(
          "select public.set_hotel_guest_portal_content($1::uuid, 'Información QA', null, null, null, null, null)",
          [hotelId],
        ),
      ),
    );
    expect(sinPermiso).toBe("42501");

    const guardar = (es: string | null, en: string | null, ci: string | null) =>
      asUserCommitting(ADMIN, (c) =>
        c.query(
          "select public.set_hotel_guest_portal_content($1::uuid, $2, $3, $4, $5, $6, $7)",
          [hotelId, es, en, "Sin fumar adentro", null, ci, "11:00"],
        ),
      );
    await guardar("Desayuno de 8 a 10", "Breakfast from 8 to 10", "15:00");

    const { rows } = await client.query<{
      info_es: string | null;
      info_en: string | null;
      rules_en: string | null;
      ci: string | null;
      co: string | null;
    }>(
      `select settings->>'guest_info_es' as info_es, settings->>'guest_info_en' as info_en,
              settings->>'guest_rules_en' as rules_en, settings->>'guest_checkin_time' as ci,
              settings->>'guest_checkout_time' as co
         from public.hotels where id = $1`,
      [hotelId],
    );
    expect(rows[0]).toMatchObject({
      info_es: "Desayuno de 8 a 10",
      info_en: "Breakfast from 8 to 10",
      rules_en: null,
      ci: "15:00",
      co: "11:00",
    });

    const horarioInvalido = await expectSqlError(() => guardar("Desayuno de 8 a 10", null, "25:00"));
    expect(horarioInvalido).toBe("23514");

    const { rows: audit } = await client.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_log
        where hotel_id = $1 and entity = 'settings' order by id desc limit 1`,
      [hotelId],
    );
    expect(audit[0].detail.guest_info_es_set).toBe(true);
    expect(JSON.stringify(audit[0].detail)).not.toContain("Desayuno");

    // Vaciar un campo lo quita de settings (no queda el texto viejo).
    await guardar("", "Breakfast from 8 to 10", "15:00");
    const { rows: despues } = await client.query<{ info_es: string | null }>(
      "select settings->>'guest_info_es' as info_es from public.hotels where id = $1",
      [hotelId],
    );
    expect(despues[0].info_es).toBeNull();
  });

  it("PDF de reglas (0130): settings.manage registra, reemplaza y quita por idioma, con auditoría", async () => {
    const pdf = (path: string, name: string, size: number) => ({
      url: `https://example.test/storage/${path}`,
      path,
      name,
      size,
      updated_at: "2026-12-14T10:00:00.000Z",
    });
    const guardar = (lang: string, p: unknown) =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.set_hotel_guest_rules_pdf($1::uuid, $2, $3::jsonb)", [
          hotelId,
          lang,
          p === null ? null : JSON.stringify(p),
        ]),
      );

    const sinPermiso = await expectSqlError(() =>
      asUserCommitting(RECEPTION, (c) =>
        c.query("select public.set_hotel_guest_rules_pdf($1::uuid, 'es', $2::jsonb)", [
          hotelId,
          JSON.stringify(pdf(`${hotelId}/reglas/1-reglas.pdf`, "Reglas.pdf", 2048)),
        ]),
      ),
    );
    expect(sinPermiso).toBe("42501");

    await guardar("es", { ...pdf(`${hotelId}/reglas/1-reglas.pdf`, "Reglas.pdf", 2048), extra: "fuera" });
    const { rows } = await client.query<{
      name: string | null;
      size: string | null;
      extra: string | null;
    }>(
      `select settings->'guest_rules_pdf_es'->>'name' as name,
              settings->'guest_rules_pdf_es'->>'size' as size,
              settings->'guest_rules_pdf_es'->>'extra' as extra
         from public.hotels where id = $1`,
      [hotelId],
    );
    expect(rows[0]).toEqual({ name: "Reglas.pdf", size: "2048", extra: null });

    expect(await expectSqlError(() => guardar("fr", pdf(`${hotelId}/reglas/1-x.pdf`, "X.pdf", 10)))).toBe("23514");
    expect(
      await expectSqlError(() =>
        guardar("es", pdf("otra-hotel/reglas/1-reglas.pdf", "Reglas.pdf", 2048)),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        guardar("es", pdf(`${hotelId}/reglas/1-reglas.pdf`, "Reglas.pdf", 20_000_000)),
      ),
    ).toBe("23514");

    await guardar("es", pdf(`${hotelId}/reglas/2-reglas.pdf`, "Reglas v2.pdf", 3000));
    const { rows: auditReplace } = await client.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_log
        where hotel_id = $1 and entity = 'settings' order by id desc limit 1`,
      [hotelId],
    );
    expect(auditReplace[0].detail.guest_rules_pdf_action).toBe("replaced");

    await guardar("es", null);
    const { rows: despues } = await client.query<{ pdf: unknown }>(
      "select settings->'guest_rules_pdf_es' as pdf from public.hotels where id = $1",
      [hotelId],
    );
    expect(despues[0].pdf).toBeNull();
    const { rows: auditRemove } = await client.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_log
        where hotel_id = $1 and entity = 'settings' order by id desc limit 1`,
      [hotelId],
    );
    expect(auditRemove[0].detail.guest_rules_pdf_action).toBe("removed");
  });

  it("PIN inicial (0131): queda pendiente una sola vez, vence a las 48 h y la reemisión vuelve a mostrarlo", async () => {
    const { rows: guestRows } = await client.query<{ id: string }>(
      `insert into public.guests (hotel_id, full_name, email)
       values ($1, 'QA Pin Inicial', 'qa-pin-inicial@demo.local') returning id`,
      [hotelId],
    );
    const { rows: bookingRows } = await client.query<{ id: string; token: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       values ($1, 'PORTAL-PIN', $2, (now() at time zone 'UTC')::date,
               (now() at time zone 'UTC')::date + 2, 'confirmed', 50000)
       returning id, checkin_token as token`,
      [hotelId, guestRows[0].id],
    );
    const pinBookingId = bookingRows[0].id;
    const pinToken = bookingRows[0].token;

    // Check-in: emite el PIN y lo deja pendiente de ver en el portal.
    const { rows: issued } = await asUserCommitting(ADMIN, (c) =>
      c.query<{ pin: string }>("select public.check_in_booking($1) as pin", [pinBookingId]),
    );
    expect(issued[0].pin).toMatch(/^\d{6}$/);

    const info = await portal(pinToken);
    expect(info.ok).toBe(true);
    expect(info.booking?.has_charge_pin).toBe(true);

    const pendiente = async () =>
      (await asAnon(async (c) => (await c.query<{ p: boolean }>("select public.stay_pin_pending($1) as p", [pinToken])).rows[0].p));
    const revelar = async () =>
      (await asAnonCommitting(async (c) => (await c.query<{ p: string | null }>("select public.reveal_stay_pin($1) as p", [pinToken])).rows[0].p));

    expect(await pendiente()).toBe(true);
    expect(await revelar()).toBe(issued[0].pin);
    expect(await revelar()).toBeNull();
    expect(await pendiente()).toBe(false);

    // Reemisión: vuelve a quedar pendiente; vencido a las 48 h ya no se muestra.
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.reissue_charge_pin($1, 'Perdió la tarjeta (QA)')", [pinBookingId]),
    );
    expect(await pendiente()).toBe(true);
    await client.query(
      "update public.bookings set charge_pin_pending_at = now() - interval '49 hours' where id = $1",
      [pinBookingId],
    );
    expect(await pendiente()).toBe(false);
    expect(await revelar()).toBeNull();
    const { rows: limpio } = await client.query<{ pendiente: string | null }>(
      "select charge_pin_pending as pendiente from public.bookings where id = $1",
      [pinBookingId],
    );
    expect(limpio[0].pendiente).toBeNull();

    // Nueva reemisión: se vuelve a ver una sola vez.
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.reissue_charge_pin($1, 'La volvió a perder (QA)')", [pinBookingId]),
    );
    expect(await pendiente()).toBe(true);
    expect(await revelar()).toMatch(/^\d{6}$/);
    expect(await revelar()).toBeNull();
  });

  it("layout del portal (0132): settings.manage guarda, audita sin contenido y el portal lo devuelve", async () => {
    const layout = {
      v: 1,
      pages: [
        {
          id: "mi-estadia",
          name_es: "Mi estadía",
          blocks: [
            { id: "pin", type: "pin", visible: true, for_companions: false, title_es: "Código de cargo" },
            { id: "t1", type: "texto", visible: true, body_es: "QA Contenido Layout único" },
          ],
        },
      ],
    };
    const guardar = (quien: string, l: unknown) =>
      asUserCommitting(quien, (c) =>
        c.query("select public.set_hotel_guest_portal_layout($1::uuid, $2::jsonb)", [
          hotelId,
          JSON.stringify(l),
        ]),
      );

    expect(await expectSqlError(() => guardar(RECEPTION, layout))).toBe("42501");

    await guardar(ADMIN, layout);
    const { rows } = await client.query<{ nombre: string | null }>(
      "select settings->'guest_portal_layout'->'pages'->0->>'name_es' as nombre from public.hotels where id = $1",
      [hotelId],
    );
    expect(rows[0].nombre).toBe("Mi estadía");

    const { rows: audit } = await client.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_log
        where hotel_id = $1 and entity = 'settings' order by id desc limit 1`,
      [hotelId],
    );
    expect(audit[0].detail.guest_portal_pages).toBe(1);
    expect(JSON.stringify(audit[0].detail)).not.toContain("QA Contenido Layout único");

    const grande = {
      ...layout,
      pages: [{ ...layout.pages[0], blocks: [{ id: "t1", type: "texto", visible: true, body_es: "x".repeat(62000) }] }],
    };
    expect(await expectSqlError(() => guardar(ADMIN, grande))).toBe("23514");
    expect(await expectSqlError(() => guardar(ADMIN, { v: 2, pages: [] }))).toBe("23514");

    const { rows: guestRows } = await client.query<{ id: string }>(
      `insert into public.guests (hotel_id, full_name, email)
       values ($1, 'QA Layout Portal', 'qa-layout-portal@demo.local') returning id`,
      [hotelId],
    );
    const { rows: bookingRows } = await client.query<{ token: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       values ($1, 'PORTAL-LAYOUT', $2, (now() at time zone 'UTC')::date,
               (now() at time zone 'UTC')::date + 2, 'checked_in', 50000)
       returning checkin_token as token`,
      [hotelId, guestRows[0].id],
    );
    const info = await portal(bookingRows[0].token);
    expect(info.ok).toBe(true);
    expect(info.hotel?.guest_portal_layout?.v).toBe(1);
    expect(info.hotel?.guest_portal_layout?.pages?.[0]?.name_es).toBe("Mi estadía");
  });

  it("acompañantes (0133): tope, revocación, vencimiento, aislamiento y sin PIN para el acompañante", async () => {
    const { rows: guestRows } = await client.query<{ id: string }>(
      `insert into public.guests (hotel_id, full_name, email)
       values ($1, 'QA Acompañantes', 'qa-acompanantes@demo.local') returning id`,
      [hotelId],
    );
    const { rows: bookingRows } = await client.query<{ id: string; token: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       values ($1, 'PORTAL-ACOMP', $2, (now() at time zone 'UTC')::date,
               (now() at time zone 'UTC')::date + 2, 'checked_in', 50000)
       returning id, checkin_token as token`,
      [hotelId, guestRows[0].id],
    );
    const acompBookingId = bookingRows[0].id;
    const titularToken = bookingRows[0].token;

    // Layout con un bloque privado (for_companions false), el pin y uno público.
    const { rows: settingsRows } = await client.query<{ settings: Record<string, unknown> }>(
      "select settings from public.hotels where id = $1",
      [hotelId],
    );
    await client.query("update public.hotels set settings = $2::jsonb where id = $1", [
      hotelId,
      JSON.stringify({
        ...settingsRows[0].settings,
        guest_portal_layout: {
          v: 1,
          pages: [
            {
              id: "mi-estadia",
              name_es: "Mi estadía",
              blocks: [
                { id: "pin", type: "pin", visible: true, for_companions: true, title_es: "PIN" },
                { id: "t1", type: "texto", visible: true, for_companions: false, title_es: "Privado", body_es: "Solo titular QA" },
                { id: "t2", type: "texto", visible: true, for_companions: true, title_es: "Para grupo", body_es: "Para acompañantes QA" },
              ],
            },
          ],
        },
      }),
    ]);

    const crear = async (label: string | null) =>
      (
        await asAnonCommitting(async (c) =>
          c.query<{ r: { id: string; token: string; label: string | null } }>(
            "select public.create_portal_companion($1::uuid, $2) as r",
            [titularToken, label],
          ),
        )
      ).rows[0].r;
    const infoCompanion = async (tok: string) =>
      (
        await asAnon(async (c) =>
          c.query<{ info: Record<string, unknown> }>(
            "select public.guest_portal_info_companion($1) as info",
            [tok],
          ),
        )
      ).rows[0].info;

    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_hotel_guest_companions_limit($1::uuid, 2)", [hotelId]),
    );

    const primero = await crear("Mamá QA");
    expect(primero.token).toMatch(/^[0-9a-f]{64}$/);
    const segundo = await crear(null);
    expect(
      await expectSqlError(() => crear("Tercero QA")),
    ).toBe("23514");

    // El acompañante ve lo informativo, sin cuenta, sin PIN y solo sus bloques.
    const vista = await infoCompanion(primero.token);
    expect(vista.ok).toBe(true);
    expect(vista.role).toBe("companion");
    expect(vista.companion).toMatchObject({ label: "Mamá QA" });
    const bookingVista = vista.booking as Record<string, unknown>;
    expect(bookingVista).not.toHaveProperty("total_cents");
    expect(bookingVista).not.toHaveProperty("balance_cents");
    const layoutVista = JSON.stringify((vista.hotel as Record<string, unknown>).guest_portal_layout);
    // La v del layout filtrado va numérica (0134): si fuera texto, el portal
    // la rechazaría y caería al layout por defecto perdiendo estos bloques.
    expect(
      ((vista.hotel as Record<string, unknown>).guest_portal_layout as { v?: unknown }).v,
    ).toBe(1);
    expect(layoutVista).toContain("Para acompañantes QA");
    expect(layoutVista).not.toContain("Solo titular QA");
    expect(layoutVista).not.toContain('"pin"');

    // El token del titular no sirve como acompañante.
    expect((await infoCompanion(titularToken)).ok).toBe(false);

    // Revocar con el token de otra reserva no revoca; con el propio, sí.
    const { rows: otroToken } = await client.query<{ token: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       values ($1, 'PORTAL-ACOMP2', $2, (now() at time zone 'UTC')::date,
               (now() at time zone 'UTC')::date + 2, 'checked_in', 50000)
       returning checkin_token as token`,
      [hotelId, guestRows[0].id],
    );
    const revocaAjeno = await asAnonCommitting(async (c) =>
      c.query<{ r: { revoked: boolean } }>(
        "select public.revoke_portal_companion($1::uuid, $2::uuid) as r",
        [otroToken[0].token, primero.id],
      ),
    );
    expect(revocaAjeno.rows[0].r.revoked).toBe(false);
    expect((await infoCompanion(primero.token)).ok).toBe(true);

    const revocaPropio = await asAnonCommitting(async (c) =>
      c.query<{ r: { revoked: boolean } }>(
        "select public.revoke_portal_companion($1::uuid, $2::uuid) as r",
        [titularToken, primero.id],
      ),
    );
    expect(revocaPropio.rows[0].r.revoked).toBe(true);
    expect((await infoCompanion(primero.token)).ok).toBe(false);

    // Vencimiento: pasado el expires_at ya no entra.
    await client.query(
      "update public.guest_portal_companions set expires_at = now() - interval '1 hour' where id = $1",
      [segundo.id],
    );
    expect((await infoCompanion(segundo.token)).ok).toBe(false);

    // Tope 0 = apagado; fuera de rango no se guarda.
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_hotel_guest_companions_limit($1::uuid, 0)", [hotelId]),
    );
    expect(await expectSqlError(() => crear("No debería"))).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUserCommitting(ADMIN, (c) =>
          c.query("select public.set_hotel_guest_companions_limit($1::uuid, 11)", [hotelId]),
        ),
      ),
    ).toBe("23514");

    // Auditoría: crear/revocar quedaron, sin el nombre ni el token.
    const { rows: audit } = await client.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_log
        where hotel_id = $1 and entity = 'guest_portal_companion' order by id desc limit 1`,
      [hotelId],
    );
    const auditJson = JSON.stringify(audit[0].detail);
    expect(auditJson).not.toContain("Mamá QA");
    expect(auditJson).not.toContain(segundo.token);
    expect(acompBookingId).toBeTruthy();
  });
});
