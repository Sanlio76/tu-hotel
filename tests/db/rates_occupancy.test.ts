import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asServiceCommitting, asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Tarifas por cantidad de personas y menores por edad (0127, Paquete 23).
 * 2099-01-05 es lunes; viernes y sábado son fin de semana (por defecto).
 */

let client: Client;
let hotelId: string;
let otherHotelId: string;
let categoryId: string;
let rateId: string;
let room: string;
let room2: string;
let roomOld: string;
let oldCategoryId: string;

const ADMIN = "f3111111-1111-4111-8111-111111111111";
const RECEP = "f3222222-2222-4222-8222-222222222222";
const OTHER = "f3333333-3333-4333-8333-333333333333";

// Ejemplo del pedido: 1 a 2 personas $500 · 3 personas $650 · 4 personas $750.
const TIERS = [
  { min_guests: 1, max_guests: 2, night_cents: 50000, weekend_night_cents: 60000 },
  { min_guests: 3, max_guests: 3, night_cents: 65000, weekend_night_cents: null },
  { min_guests: 4, max_guests: 4, night_cents: 75000, weekend_night_cents: 90000 },
];

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [id],
  );
}

async function quote(
  roomId: string,
  checkIn: string,
  checkOut: string,
  adults: number | null,
  ages: number[] | null = null,
): Promise<number | null> {
  const { rows } = await client.query<{ total_cents: number | null }>(
    "select total_cents from public.room_stay_quote_people($1, $2::date, $3::date, $4, null, $5::smallint[])",
    [roomId, checkIn, checkOut, adults, ages],
  );
  return rows[0].total_cents;
}

async function setPricing(userId: string, mode: string, tiers: unknown) {
  return asUserCommitting(userId, (c) =>
    c.query("select public.set_rate_pricing($1, $2, $3::jsonb)", [rateId, mode, JSON.stringify(tiers)]),
  );
}

async function panelBooking(roomIds: string[], adults: number, children = 0, ages: number[] | null = null) {
  const id = await asUserCommitting(ADMIN, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `select public.create_booking($1, '2099-01-05', '2099-01-07', $2::uuid[],
         p_guest_name => 'Huésped Personas', p_adults => $3, p_children => $4,
         p_children_ages => $5::smallint[]) as id`,
      [hotelId, roomIds, adults, children, ages],
    );
    return rows[0].id;
  });
  const { rows } = await client.query<{ total_cents: number; priced_by_guests: boolean }>(
    "select total_cents, priced_by_guests from public.bookings where id = $1",
    [id],
  );
  return { id, ...rows[0] };
}

async function cancel(bookingId: string) {
  await client.query("update public.booking_rooms set status = 'cancelled' where booking_id = $1", [bookingId]);
  await client.query("update public.bookings set status = 'cancelled' where id = $1", [bookingId]);
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "occ-admin@demo.local");
  await createUser(RECEP, "occ-recep@demo.local");
  await createUser(OTHER, "occ-other@demo.local");
  hotelId = await createHotel(client, "occ-hotel", "Hotel Personas");
  otherHotelId = await createHotel(client, "occ-otro", "Hotel Personas Otro");
  await client.query("update public.hotels set published = true where id = $1", [hotelId]);
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  await addMember(client, otherHotelId, OTHER, "hotel_admin");

  categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'depto', 'Departamento', 40000, 0, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  rateId = (
    await client.query<{ rate_id: string }>("select rate_id from public.room_categories where id = $1", [categoryId])
  ).rows[0].rate_id;
  room = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order) values ($1, $2, 'D-1', 1) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  room2 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order) values ($1, $2, 'D-2', 2) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  // Tipo con persona extra (lo de siempre) para la prueba de regresión.
  oldCategoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 10000, 3000, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  roomOld = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order) values ($1, $2, 'P-1', 3) returning id`,
      [hotelId, oldCategoryId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.end();
});

describe("tarifa por persona extra (lo de siempre)", () => {
  it("cobra igual que antes, con y sin personas, y room_stay_price no cambia", async () => {
    // Lunes a miércoles: 2 noches de $100 + persona extra $30.
    expect(await quote(roomOld, "2099-01-05", "2099-01-07", null)).toBe(20000);
    expect(await quote(roomOld, "2099-01-05", "2099-01-07", 1)).toBe(20000);
    expect(await quote(roomOld, "2099-01-05", "2099-01-07", 3)).toBe(20000 + 2 * 2 * 3000);
    const { rows } = await client.query<{ p: number }>(
      "select public.room_stay_price($1, '2099-01-05', '2099-01-07', 3) as p",
      [roomOld],
    );
    expect(rows[0].p).toBe(32000);
    // Sin tramos de menores cargados, los menores no cambian el precio.
    expect(await quote(roomOld, "2099-01-05", "2099-01-07", 1, [5, 14])).toBe(20000);
  });
});

describe("tarifa por cantidad de personas", () => {
  it("Recepción y otro hotel no la pueden cambiar", async () => {
    expect(await expectSqlError(() => setPricing(RECEP, "by_occupancy", TIERS))).toBe("42501");
    expect(await expectSqlError(() => setPricing(OTHER, "by_occupancy", TIERS))).toBe("42501");
  });

  it("rechaza tramos con hueco, superpuestos o que no empiezan en 1", async () => {
    const gap = [
      { min_guests: 1, max_guests: 2, night_cents: 50000 },
      { min_guests: 4, max_guests: 4, night_cents: 75000 },
    ];
    const overlap = [
      { min_guests: 1, max_guests: 2, night_cents: 50000 },
      { min_guests: 2, max_guests: 3, night_cents: 65000 },
    ];
    const notFromOne = [{ min_guests: 2, max_guests: 4, night_cents: 50000 }];
    for (const tiers of [gap, overlap, notFromOne, []]) {
      expect(await expectSqlError(() => setPricing(ADMIN, "by_occupancy", tiers))).toBe("23514");
    }
  });

  it("cobra cada tramo: 1-2 = $500, 3 = $650, 4 = $750; 5 no tiene precio", async () => {
    await setPricing(ADMIN, "by_occupancy", TIERS);
    expect(await quote(room, "2099-01-05", "2099-01-06", 1)).toBe(50000);
    expect(await quote(room, "2099-01-05", "2099-01-06", 2)).toBe(50000);
    expect(await quote(room, "2099-01-05", "2099-01-06", 3)).toBe(65000);
    expect(await quote(room, "2099-01-05", "2099-01-06", 4)).toBe(75000);
    expect(await quote(room, "2099-01-05", "2099-01-06", 5)).toBeNull();
    // Sin personas (listado): el primer tramo. La noche de la tarifa queda igual al primer tramo.
    expect(await quote(room, "2099-01-05", "2099-01-06", null)).toBe(50000);
    const { rows } = await client.query(
      "select pricing_mode, night_cents, weekend_night_cents from public.rates where id = $1",
      [rateId],
    );
    expect(rows[0]).toEqual({ pricing_mode: "by_occupancy", night_cents: 50000, weekend_night_cents: 60000 });
  });

  it("el fin de semana usa su columna (vacía = igual) y la estadía mixta respeta la regla", async () => {
    // Jueves 8 a domingo 11: jueves de semana, viernes y sábado de fin de semana.
    expect(await quote(room, "2099-01-08", "2099-01-11", 2)).toBe(50000 + 2 * 60000);
    expect(await quote(room, "2099-01-08", "2099-01-11", 3)).toBe(3 * 65000);
    expect(await quote(room, "2099-01-08", "2099-01-11", 4)).toBe(75000 + 2 * 90000);
    await client.query("update public.hotels set mixed_stay_rule = 'all_weekday' where id = $1", [hotelId]);
    expect(await quote(room, "2099-01-08", "2099-01-11", 4)).toBe(3 * 75000);
    await client.query("update public.hotels set mixed_stay_rule = 'per_night' where id = $1", [hotelId]);
  });

  it("el Panel cobra por personas con una habitación y sin personas con varias", async () => {
    for (const [adults, perNight] of [
      [1, 50000],
      [2, 50000],
      [3, 65000],
      [4, 75000],
    ] as const) {
      const b = await panelBooking([room], adults);
      expect(b.total_cents).toBe(2 * perNight);
      expect(b.priced_by_guests).toBe(true);
      await cancel(b.id);
    }
    const two = await panelBooking([room, room2], 4);
    expect(two.total_cents).toBe(2 * 2 * 50000);
    expect(two.priced_by_guests).toBe(false);
    await cancel(two.id);
    expect(
      await expectSqlError(() => panelBooking([room], 5)),
    ).toBe("23514");
  });

  it("la cotización del Panel es lo que se cobra", async () => {
    const shown = await asUser(ADMIN, async (c) => {
      const { rows } = await c.query<{ total_cents: number; by_guests: boolean }>(
        "select total_cents, by_guests from public.panel_booking_quote($1, $2::uuid[], '2099-01-05', '2099-01-07', 3, null)",
        [hotelId, [room]],
      );
      return rows[0];
    });
    const b = await panelBooking([room], 3);
    expect(shown).toEqual({ total_cents: b.total_cents, by_guests: true });
    await cancel(b.id);
    expect(
      await expectSqlError(() =>
        asUser(OTHER, (c) =>
          c.query("select * from public.panel_booking_quote($1, $2::uuid[], '2099-01-05', '2099-01-07', 3, null)", [
            hotelId,
            [room],
          ]),
        ),
      ),
    ).toBe("42501");
  });

  it("la web cobra lo mismo que muestra, para 2, 3 y 4 personas; 5 se rechaza", async () => {
    for (const [adults, perNight] of [
      [2, 50000],
      [3, 65000],
      [4, 75000],
    ] as const) {
      const shown = await asAnon(async (c) => {
        const { rows } = await c.query<{ total_cents: number }>(
          "select total_cents from public.public_category_quote($1, $2, '2099-01-05', '2099-01-07', $3, null)",
          [hotelId, categoryId, adults],
        );
        return rows[0].total_cents;
      });
      const id = await asServiceCommitting(async (c) => {
        const { rows } = await c.query<{ id: string }>(
          `select public.create_web_booking_server($1::uuid, '2099-01-05', '2099-01-07', $2::uuid, 1,
             'Huésped Web', $3, '', null, $4) as id`,
          [hotelId, categoryId, `web${adults}@demo.local`, adults],
        );
        return rows[0].id;
      });
      const { rows } = await client.query<{ total_cents: number }>(
        "select total_cents from public.bookings where id = $1",
        [id],
      );
      expect(rows[0].total_cents).toBe(2 * perNight);
      expect(shown).toBe(2 * perNight);
      await cancel(id);
    }
    const code = await expectSqlError(() =>
      asServiceCommitting((c) =>
        c.query(
          `select public.create_web_booking_server($1::uuid, '2099-01-05', '2099-01-07', $2::uuid, 1,
             'Huésped Web', 'web5@demo.local', '', null, 5)`,
          [hotelId, categoryId],
        ),
      ),
    );
    expect(code).toBe("23514");
  });

  it("los tramos de otro hotel no se ven y el cambio queda auditado", async () => {
    const seen = await asUser(OTHER, async (c) =>
      (await c.query("select id from public.rate_occupancy_prices where hotel_id = $1", [hotelId])).rowCount,
    );
    expect(seen).toBe(0);
    const mine = await asUser(ADMIN, async (c) =>
      (await c.query("select id from public.rate_occupancy_prices where hotel_id = $1", [hotelId])).rowCount,
    );
    expect(mine).toBe(3);
    const audit = await client.query(
      "select detail from public.audit_log where entity = 'rate_pricing' and hotel_id = $1 order by id",
      [hotelId],
    );
    expect(audit.rowCount).toBeGreaterThan(0);
    expect(audit.rows[0].detail.after.pricing_mode).toBe("by_occupancy");
    expect(audit.rows[0].detail.before.pricing_mode).toBe("extra_person");
  });
});

describe("menores por edad", () => {
  it("rechaza tramos de edad con hueco o superpuestos y sin permiso", async () => {
    const gap = [
      { min_age: 0, max_age: 2, charge: "free" },
      { min_age: 5, max_age: 17, charge: "as_adult" },
    ];
    expect(
      await expectSqlError(() =>
        asUserCommitting(ADMIN, (c) => c.query("select public.set_child_age_bands($1, $2::jsonb)", [hotelId, JSON.stringify(gap)])),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUserCommitting(RECEP, (c) => c.query("select public.set_child_age_bands($1, '[]'::jsonb)", [hotelId])),
      ),
    ).toBe("42501");
  });

  it("gratis, monto fijo o como adulto, en las dos formas de cobro", async () => {
    const bands = [
      { min_age: 0, max_age: 2, charge: "free" },
      { min_age: 3, max_age: 11, charge: "fixed", night_cents: 10000 },
      { min_age: 12, max_age: 17, charge: "as_adult" },
    ];
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.set_child_age_bands($1, $2::jsonb)", [hotelId, JSON.stringify(bands)]),
    );
    // Por personas: 2 adultos + uno de 14 (cuenta como adulto) = tramo 3; + uno de 5 = $100 fijo; + bebé gratis.
    expect(await quote(room, "2099-01-05", "2099-01-06", 2, [1, 5, 14])).toBe(65000 + 10000);
    // Persona extra: 2 adultos + 14 años = 3 personas; + $100 por el de 5 años.
    expect(await quote(roomOld, "2099-01-05", "2099-01-06", 2, [1, 5, 14])).toBe(10000 + 2 * 3000 + 10000);
    // El Panel pide la edad de cada menor cuando hay tramos.
    expect(await expectSqlError(() => panelBooking([room], 2, 1, null))).toBe("23514");
    const b = await panelBooking([room], 2, 2, [5, 14]);
    expect(b.total_cents).toBe(2 * (65000 + 10000));
    await cancel(b.id);
  });
});

describe("cambiar las personas de una reserva", () => {
  it("recalcula con confirmación, no toca los pagos y queda auditado", async () => {
    const b = await panelBooking([room], 2);
    expect(b.total_cents).toBe(100000);
    await client.query(
      `insert into public.payments (hotel_id, booking_id, amount_cents, method, type)
       values ($1, $2, 30000, 'cash', 'deposit')`,
      [hotelId, b.id],
    );
    const preview = await asUser(ADMIN, async (c) => {
      const { rows } = await c.query(
        "select * from public.booking_guests_quote($1, 4, null)",
        [b.id],
      );
      return rows[0];
    });
    expect(preview).toEqual({ old_total_cents: 100000, new_total_cents: 150000, repriced: true });
    expect(
      await expectSqlError(() =>
        asUserCommitting(ADMIN, (c) => c.query("select * from public.set_booking_guests($1, 4, null, false)", [b.id])),
      ),
    ).toBe("23514");
    await asUserCommitting(ADMIN, (c) => c.query("select * from public.set_booking_guests($1, 4, null, true)", [b.id]));
    const { rows } = await client.query(
      `select b.adults, b.total_cents, (select sum(amount_cents)::int from public.payments where booking_id = b.id) as paid
       from public.bookings b where b.id = $1`,
      [b.id],
    );
    expect(rows[0]).toEqual({ adults: 4, total_cents: 150000, paid: 30000 });
    const audit = await client.query(
      "select action from public.audit_log where entity = 'booking' and entity_id = $1 and action = 'update_guests'",
      [b.id],
    );
    expect(audit.rowCount).toBe(1);
    expect(
      await expectSqlError(() =>
        asUserCommitting(OTHER, (c) => c.query("select * from public.set_booking_guests($1, 2, null, true)", [b.id])),
      ),
    ).toBe("42501");
  });

  it("una reserva vieja del Panel (sin personas) conserva su precio al moverla", async () => {
    const b = await panelBooking([roomOld], 3);
    expect(b.total_cents).toBe(20000 + 2 * 2 * 3000);
    // Simula una reserva hecha antes del Paquete 23: el Panel no sumaba personas.
    await client.query("update public.bookings set priced_by_guests = false where id = $1", [b.id]);
    const line = await client.query<{ id: string }>("select id from public.booking_rooms where booking_id = $1", [b.id]);
    await asUserCommitting(ADMIN, (c) =>
      c.query("select * from public.move_booking_room($1, $2, '2099-01-12', '2099-01-14', true)", [
        line.rows[0].id,
        roomOld,
      ]),
    );
    const { rows } = await client.query("select total_cents from public.bookings where id = $1", [b.id]);
    expect(rows[0].total_cents).toBe(20000);
  });
  it("el personal puede leer las columnas nuevas de bookings (0128)", async () => {
    const { rows } = await client.query(
      `select has_column_privilege('authenticated', 'public.bookings', c, 'select') as ok
         from unnest(array['children_ages', 'priced_by_guests']) as c`,
    );
    expect(rows.map((r) => r.ok)).toEqual([true, true]);
    const { rows: anon } = await client.query(
      `select has_column_privilege('anon', 'public.bookings', 'children_ages', 'select') as ok`,
    );
    expect(anon[0].ok).toBe(false);
  });
});
