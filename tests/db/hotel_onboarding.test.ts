import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asServiceCommitting, asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let nuevo: string;
let viejo: string;
let catId: string;

const OWNER = "cccccccc-cccc-4ccc-8ccc-910700000001";
const RECEP = "cccccccc-cccc-4ccc-8ccc-910700000002";
const OWNER_VIEJO = "cccccccc-cccc-4ccc-8ccc-910700000003";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`,
    [id],
  );
}

async function onboarding(hotelId: string) {
  const { rows } = await client.query("select settings->'onboarding' as o from public.hotels where id = $1", [hotelId]);
  return rows[0].o as { required?: boolean; steps?: Record<string, boolean>; completed_at?: string } | null;
}

function webBookingSql() {
  return `select public.create_web_booking_server(
    $1::uuid, '2030-05-01'::date, '2030-05-02'::date, $2::uuid, 1,
    'Huésped', 'h@demo.local', '', null, 1, '203.0.113.71')`;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(OWNER, "onb-owner@demo.local");
  await createUser(RECEP, "onb-recep@demo.local");
  await createUser(OWNER_VIEJO, "onb-viejo@demo.local");

  nuevo = await createHotel(client, "onb-nuevo", "Hotel Nuevo");
  viejo = await createHotel(client, "onb-viejo", "Hotel Viejo");
  await client.query(
    `update public.hotels set published = true,
       settings = settings || '{"onboarding": {"required": true}}'::jsonb where id = $1`,
    [nuevo],
  );
  await client.query("update public.hotels set published = true where id = $1", [viejo]);
  await addMember(client, nuevo, OWNER, "hotel_admin");
  await addMember(client, nuevo, RECEP, "reception");
  await addMember(client, viejo, OWNER_VIEJO, "hotel_admin");

  catId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code, base_price_cents)
       values ($1, 'Doble', 'doble', 0) returning id`,
      [nuevo],
    )
  ).rows[0].id;
  await client.query(`insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '1')`, [nuevo, catId]);
  await client.query(`insert into public.website_content (hotel_id, draft, published) values ($1, '{}', '{}')`, [nuevo]);
  // Desde la 0157 publish_website_content exige la fila (sin ella falla):
  // el hotel viejo la tiene porque el backfill la crea para todos.
  await client.query(`insert into public.website_content (hotel_id, draft, published) values ($1, '{}', '{}')`, [viejo]);
});

afterAll(async () => {
  if (!client) return;
  for (const t of ["booking_rooms", "bookings", "guests", "rooms", "room_categories", "website_content", "memberships"]) {
    await client.query(`delete from public.${t} where hotel_id = any($1::uuid[])`, [[nuevo, viejo]]);
  }
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[OWNER, RECEP, OWNER_VIEJO]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[OWNER, RECEP, OWNER_VIEJO]]);
  await client.end();
});

describe("asistente de primer ingreso (0107)", () => {
  it("con el asistente pendiente no se publica el sitio ni se reciben reservas web", async () => {
    expect(
      await expectSqlError(() => asUser(OWNER, (c) => c.query("select public.publish_website_content($1)", [nuevo]))),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUser(OWNER, (c) => c.query("select public.set_site_published($1, true)", [nuevo])),
      ),
    ).toBe("23514");
    // Despublicar sí se puede.
    await asUser(OWNER, (c) => c.query("select public.set_site_published($1, false)", [nuevo]));
    expect(
      await expectSqlError(() => asServiceCommitting((c) => c.query(webBookingSql(), [nuevo, catId]))),
    ).toBe("42501");
  });

  it("los hoteles existentes, sin la marca, no cambian", async () => {
    const { rows } = await client.query("select public.hotel_onboarding_pending($1) as p", [viejo]);
    expect(rows[0].p).toBe(false);
    await asUser(OWNER_VIEJO, (c) => c.query("select public.publish_website_content($1)", [viejo]));
  });

  it("solo quien gestiona la configuración completa pasos", async () => {
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) =>
          c.query("select public.save_onboarding_basics($1, 'X Hotel', 'America/Argentina/Buenos_Aires', 'a@b.co')", [
            nuevo,
          ]),
        ),
      ),
    ).toBe("42501");
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.complete_onboarding_step($1, 'cargos')", [nuevo])),
      ),
    ).toBe("42501");
  });

  it("valida zona horaria, email, vencimiento y que haya habitaciones con precio", async () => {
    const basics = (tz: string, email: string) =>
      expectSqlError(() =>
        asUser(OWNER, (c) =>
          c.query("select public.save_onboarding_basics($1, 'Hotel Nuevo', $2, $3)", [nuevo, tz, email]),
        ),
      );
    expect(await basics("Marte/Olympus", "a@b.co")).toBe("23514");
    expect(await basics("America/Argentina/Buenos_Aires", "no-email")).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUser(OWNER, (c) => c.query("select public.set_web_booking_ttl($1, 0)", [nuevo])),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUser(OWNER, (c) => c.query("select public.complete_onboarding_step($1, 'habitaciones')", [nuevo])),
      ),
    ).toBe("23514");
  });

  it("con los 4 pasos se cierra el asistente y se habilita todo", async () => {
    await asUserCommitting(OWNER, async (c) => {
      await c.query(
        "select public.save_onboarding_basics($1, 'Hotel Nuevo SA', 'America/Argentina/Cordoba', 'Reservas@Nuevo.test', '+54 11', null)",
        [nuevo],
      );
      await c.query("select public.set_web_booking_ttl($1, 12)", [nuevo]);
      await c.query("select public.complete_onboarding_step($1, 'reservas')", [nuevo]);
      await c.query("select public.complete_onboarding_step($1, 'cargos')", [nuevo]);
    });
    let o = await onboarding(nuevo);
    expect(o?.steps).toEqual({ datos: true, reservas: true, cargos: true });
    expect(o?.completed_at).toBeUndefined();

    await client.query("update public.room_categories set base_price_cents = 50000 where id = $1", [catId]);
    await asUserCommitting(OWNER, (c) => c.query("select public.complete_onboarding_step($1, 'habitaciones')", [nuevo]));
    o = await onboarding(nuevo);
    expect(o?.completed_at).toBeTruthy();

    const { rows } = await client.query(
      "select name, timezone, contact, settings->>'web_booking_ttl_hours' as ttl from public.hotels where id = $1",
      [nuevo],
    );
    expect(rows[0]).toMatchObject({ name: "Hotel Nuevo SA", timezone: "America/Argentina/Cordoba", ttl: "12" });
    expect(rows[0].contact.email).toBe("reservas@nuevo.test");

    await asUser(OWNER, (c) => c.query("select public.publish_website_content($1)", [nuevo]));
    await client.query("update public.hotels set published = true where id = $1", [nuevo]);
    const id = await asServiceCommitting((c) => c.query(webBookingSql(), [nuevo, catId]));
    expect(id.rows[0].create_web_booking_server).toBeTruthy();
  });
});
