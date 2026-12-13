import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/** Tarifas, etapa 2: semana y fin de semana (0118, D-199, E.130). 2099-01-01 es jueves. */

let client: Client;
let hotelId: string;
let categoryId: string;
let rateId: string;
let room: string;
let roomOwn: string;

const ADMIN = "e1111111-1111-4111-8111-111111111111";
const RECEP = "e2222222-2222-4222-8222-222222222222";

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

async function stay(roomId: string, checkIn: string, checkOut: string, adults: number | null) {
  const { rows } = await client.query<{ p: number }>(
    "select public.room_stay_price($1, $2::date, $3::date, $4) as p",
    [roomId, checkIn, checkOut, adults],
  );
  return rows[0].p;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "weekend-admin@demo.local");
  await createUser(RECEP, "weekend-recep@demo.local");
  hotelId = await createHotel(client, "weekend-hotel", "Hotel Fin de Semana");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");

  categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 10000, 3000, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  rateId = (
    await client.query<{ rate_id: string }>(
      "select rate_id from public.room_categories where id = $1",
      [categoryId],
    )
  ).rows[0].rate_id;
  room = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'W-1') returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  roomOwn = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, base_price_cents)
       values ($1, $2, 'W-2', 12000) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.end();
});

describe("fin de semana (0118)", () => {
  it("sin precio de fin de semana cargado, todo igual que antes", async () => {
    expect(await stay(room, "2099-01-01", "2099-01-05", null)).toBe(40000);
    expect(await stay(room, "2099-01-01", "2099-01-05", 3)).toBe((10000 + 3000 * 2) * 4);
  });

  it("con precio de fin de semana: viernes y sábado a su precio (por defecto)", async () => {
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.update_rate($1, 'Tarifa Doble', 10000, 3000, 15000, 0)", [rateId]),
    );
    // jueves, viernes, sábado, domingo
    expect(await stay(room, "2099-01-01", "2099-01-05", null)).toBe(10000 * 2 + 15000 * 2);
    // persona extra 0 en fin de semana = igual a la noche de fin de semana
    expect(await stay(room, "2099-01-02", "2099-01-03", 2)).toBe(30000);
    // el precio propio de una habitación vale todas las noches
    expect(await stay(roomOwn, "2099-01-01", "2099-01-05", null)).toBe(48000);
  });

  it("la reserva del panel cobra noche por noche", async () => {
    const bookingId = await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `select public.create_booking($1, '2099-01-01', '2099-01-05', $2::uuid[],
           p_guest_name => 'Huésped Finde') as id`,
        [hotelId, [room]],
      );
      return rows[0].id;
    });
    const line = await client.query(
      "select price_cents from public.booking_rooms where booking_id = $1",
      [bookingId],
    );
    expect(line.rows[0].price_cents).toBe(50000);
  });

  it("el hotel elige la regla de estadía mixta y las noches; queda auditado", async () => {
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_weekend_settings($1, '{5,6}'::smallint[], 'all_weekday')", [
        hotelId,
      ]),
    );
    expect(await stay(room, "2099-01-01", "2099-01-05", null)).toBe(40000);
    // Estadía solo de fin de semana: la regla no aplica.
    expect(await stay(room, "2099-01-02", "2099-01-04", null)).toBe(30000);

    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_weekend_settings($1, '{5,6,7}'::smallint[], 'per_night')", [
        hotelId,
      ]),
    );
    expect(await stay(room, "2099-01-01", "2099-01-05", null)).toBe(10000 + 15000 * 3);

    const audit = await client.query(
      "select detail from public.audit_log where entity = 'weekend_settings' and hotel_id = $1 order by id",
      [hotelId],
    );
    expect(audit.rowCount).toBe(2);
    expect(audit.rows[1].detail.after.mixed_stay_rule).toBe("per_night");
  });

  it("Recepción no cambia la configuración; valores inválidos se rechazan", async () => {
    const perm = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query("select public.set_weekend_settings($1, '{6}'::smallint[], 'per_night')", [hotelId]),
      ),
    );
    expect(perm).toBe("42501");
    const bad = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.set_weekend_settings($1, '{8}'::smallint[], 'per_night')", [hotelId]),
      ),
    );
    expect(bad).toBe("23514");
  });

  it("la web pública recibe precios de fin de semana y la configuración", async () => {
    const rows = await asAnon(async (c) =>
      (
        await c.query<{
          from_night_cents: number;
          from_weekend_night_cents: number;
          weekend_nights: number[];
          mixed_stay_rule: string;
        }>("select * from public.public_category_prices($1)", [hotelId])
      ).rows,
    );
    expect(rows[0]).toMatchObject({
      from_night_cents: 10000,
      from_weekend_night_cents: 12000,
      weekend_nights: [5, 6, 7],
      mixed_stay_rule: "per_night",
    });
  });
});
