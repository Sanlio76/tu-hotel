import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Extras de tarifa (0137, M5): por estadía una vez o por noche, como renglones
 * aparte en la cotización única. Sin fin de semana (weekend_nights vacío):
 * la tarifa automática cobra 10000/noche + 3000 por persona extra.
 */

let client: Client;
let hotelId: string;
let otherHotelId: string;
let categoryId: string;
let rateId: string;
let roomId: string;
let roomOwnId: string;
let roomRateId: string;
let ownRateId: string;
let stayExtraId: string;
let nightExtraId: string;
let snapshotBookingId: string;
let snapshotGuestId: string;

const ADMIN = "70000020-0020-4700-8700-000000000020";
const RECEP = "70000021-0021-4700-8700-000000000021";
const OTHER = "70000022-0022-4700-8700-000000000022";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

type Quote = {
  total_cents: number | null;
  normal_cents: number | null;
  promo_name: string | null;
  extras_per_stay_cents: number | null;
  extras_per_night_cents: number | null;
};

async function quote(room: string, ci: string, co: string, adults: number | null = 1): Promise<Quote> {
  const { rows } = await client.query<Quote>(
    "select * from public.room_stay_quote_people($1, $2::date, $3::date, $4, null, null)",
    [room, ci, co, adults],
  );
  return rows[0];
}

async function createExtra(user: string, rate: string, name: string, cents: number, mode: string): Promise<string> {
  return asUserCommitting(user, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      "select public.create_rate_extra($1, $2, $3, $4) as id",
      [rate, name, cents, mode],
    );
    return rows[0].id;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "extras-admin@demo.local");
  await createUser(RECEP, "extras-recep@demo.local");
  await createUser(OTHER, "extras-other@demo.local");
  hotelId = await createHotel(client, "extras-hotel", "Hotel Extras");
  otherHotelId = await createHotel(client, "extras-otro", "Hotel Extras Otro");
  await client.query("update public.hotels set published = true, weekend_nights = '{}' where id = $1", [hotelId]);
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  await addMember(client, otherHotelId, OTHER, "hotel_admin");

  categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 10000, 3000, 4) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  rateId = (
    await client.query<{ rate_id: string }>("select rate_id from public.room_categories where id = $1", [categoryId])
  ).rows[0].rate_id;
  roomId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order) values ($1, $2, 'E-1', 1) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  roomRateId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order) values ($1, $2, 'E-2', 2) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  roomOwnId = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order, base_price_cents, extra_guest_cents)
       values ($1, $2, 'E-3', 3, 90000, 0) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;

  ownRateId = await asUserCommitting(ADMIN, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      "select public.create_rate($1, 'Tarifa con extras propios', 20000, 0) as id",
      [hotelId],
    );
    return rows[0].id;
  });
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.promos where hotel_id = $1", [hotelId]);
  await client.query("delete from public.bookings where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rate_extras where hotel_id = $1", [hotelId]);
  await client.query("delete from public.guests where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rooms where hotel_id = $1", [hotelId]);
  await client.query("delete from public.room_categories where hotel_id = $1", [hotelId]);
  await client.query("delete from public.rates where hotel_id = $1", [hotelId]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [[hotelId, otherHotelId]]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [[hotelId, otherHotelId]]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP, OTHER]]);
  await client.end();
});

describe("extras de tarifa (0137)", () => {
  it("una reserva ya hecha conserva su precio aunque se carguen extras después", async () => {
    snapshotGuestId = (
      await client.query<{ id: string }>(
        `insert into public.guests (hotel_id, full_name) values ($1, 'Huésped Foto') returning id`,
        [hotelId],
      )
    ).rows[0].id;
    snapshotBookingId = (
      await client.query<{ id: string }>(
        `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, total_cents, status)
         values ($1, 'EXTRA-FOTO-1', $2, '2099-02-01', '2099-02-03', 123456, 'confirmed') returning id`,
        [hotelId, snapshotGuestId],
      )
    ).rows[0].id;

    const tempId = await createExtra(ADMIN, rateId, "Posterior a la reserva", 77700, "per_stay");
    const { rows } = await client.query<{ total_cents: number }>(
      "select total_cents from public.bookings where id = $1",
      [snapshotBookingId],
    );
    expect(rows[0].total_cents).toBe(123456);

    await asUserCommitting(ADMIN, (c) => c.query("select public.archive_rate_extra($1)", [tempId]));
  });

  it("crea extras por estadía y por noche; cotiza 1 y 3 noches como renglones aparte", async () => {
    stayExtraId = await createExtra(ADMIN, rateId, "Bandeja de bienvenida", 250000, "per_stay");
    nightExtraId = await createExtra(ADMIN, rateId, "Limpieza", 500000, "per_night");

    const one = await quote(roomId, "2099-01-05", "2099-01-06", 1);
    expect(one).toEqual({
      total_cents: 760000,
      normal_cents: 10000,
      promo_id: null,
      promo_name: null,
      extras_per_stay_cents: 250000,
      extras_per_night_cents: 500000,
    });

    const three = await quote(roomId, "2099-01-05", "2099-01-08", 1);
    expect(three.total_cents).toBe(1780000);
    expect(three.normal_cents).toBe(30000);
    expect(three.extras_per_stay_cents).toBe(250000);
    expect(three.extras_per_night_cents).toBe(1500000);

    // Con persona extra: los extras no cambian (son por habitación, no por persona).
    const twoGuests = await quote(roomId, "2099-01-05", "2099-01-06", 2);
    expect(twoGuests.normal_cents).toBe(13000);
    expect(twoGuests.total_cents).toBe(763000);

    // El atajo de siempre también suma los extras.
    const { rows } = await client.query<{ total: number }>(
      "select public.room_stay_price($1, '2099-01-05'::date, '2099-01-06'::date, 1) as total",
      [roomId],
    );
    expect(rows[0].total).toBe(760000);
  });

  it("room_stay_extras_quote detalla cada renglón por noche", async () => {
    const { rows } = await client.query(
      "select * from public.room_stay_extras_quote($1, '2099-01-05'::date, '2099-01-08'::date) order by name",
      [roomId],
    );
    expect(rows).toEqual([
      {
        rate_extra_id: stayExtraId,
        name: "Bandeja de bienvenida",
        mode: "per_stay",
        amount_cents: 250000,
        currency: expect.any(String),
        nights: 3,
        total_cents: 250000,
      },
      {
        rate_extra_id: nightExtraId,
        name: "Limpieza",
        mode: "per_night",
        amount_cents: 500000,
        currency: expect.any(String),
        nights: 3,
        total_cents: 1500000,
      },
    ]);
  });

  it("panel y web suman los mismos extras en su total", async () => {
    const { rows: panel } = await asUser(ADMIN, async (c) =>
      c.query(
        `select * from public.panel_booking_quote($1, $2::uuid[], '2099-01-05'::date, '2099-01-06'::date, 1)`,
        [hotelId, [roomId]],
      ),
    );
    expect(panel[0]).toMatchObject({
      room_id: roomId,
      total_cents: 760000,
      normal_cents: 10000,
      extras_per_stay_cents: 250000,
      extras_per_night_cents: 500000,
    });

    // La web cotiza la habitación más barata del tipo (D-204): con la de precio
    // propio en la misma categoría ganaría esa (90000 sin extras). Para ver los
    // extras en la web se usa un tipo propio con la misma tarifa de fondo.
    const pubCategoryId = (
      await client.query<{ id: string }>(
        `insert into public.room_categories (hotel_id, code, name, base_price_cents, extra_guest_cents, max_occupancy)
         values ($1, 'suite', 'Suite', 10000, 3000, 4) returning id`,
        [hotelId],
      )
    ).rows[0].id;
    const pubRateId = (
      await client.query<{ rate_id: string }>("select rate_id from public.room_categories where id = $1", [
        pubCategoryId,
      ])
    ).rows[0].rate_id;
    const pubRoomId = (
      await client.query<{ id: string }>(
        `insert into public.rooms (hotel_id, category_id, code, sort_order) values ($1, $2, 'E-9', 9) returning id`,
        [hotelId, pubCategoryId],
      )
    ).rows[0].id;
    await client.query("update public.rooms set rate_id = $1 where id = $2", [rateId, pubRoomId]);
    expect(pubRateId).toBeTruthy();
    const { rows: pub } = await client.query(
      `select * from public.public_category_quote($1, $2, '2099-01-05'::date, '2099-01-06'::date, 1)`,
      [hotelId, pubCategoryId],
    );
    expect(pub[0]).toMatchObject({
      total_cents: 760000,
      normal_cents: 10000,
      extras_per_stay_cents: 250000,
      extras_per_night_cents: 500000,
    });
  });

  it("una habitación con precio propio no suma extras de su tipo", async () => {
    const { rows } = await client.query(
      "select * from public.room_stay_extras_quote($1, '2099-01-05'::date, '2099-01-06'::date)",
      [roomOwnId],
    );
    expect(rows).toEqual([]);
    const q = await quote(roomOwnId, "2099-01-05", "2099-01-06", 1);
    expect(q).toMatchObject({ total_cents: 90000, extras_per_stay_cents: 0, extras_per_night_cents: 0 });
  });

  it("una habitación con tarifa propia suma solo los extras de su tarifa", async () => {
    await createExtra(ADMIN, ownRateId, "Extra propio", 100000, "per_night");
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.assign_rate($1, $2, '{}', $3::uuid[])", [hotelId, ownRateId, [roomRateId]]),
    );
    const q = await quote(roomRateId, "2099-01-05", "2099-01-07", 1);
    expect(q.normal_cents).toBe(40000);
    expect(q.extras_per_stay_cents).toBe(0);
    expect(q.extras_per_night_cents).toBe(200000);
    expect(q.total_cents).toBe(240000);
  });

  it("permisos: sin rates.edit no crea/edita/archiva; otro hotel no ve ni toca los extras", async () => {
    expect(
      await expectSqlError(() => createExtra(RECEP, rateId, "Extra recepción", 100, "per_stay")),
    ).toBe("42501");
    expect(
      await expectSqlError(() =>
        asUserCommitting(RECEP, (c) =>
          c.query("select public.update_rate_extra($1, 'X', 1, 'per_stay')", [stayExtraId]),
        ),
      ),
    ).toBe("42501");
    expect(
      await expectSqlError(() =>
        asUserCommitting(RECEP, (c) => c.query("select public.archive_rate_extra($1)", [stayExtraId])),
      ),
    ).toBe("42501");
    expect(await expectSqlError(() => createExtra(OTHER, rateId, "Extra ajeno", 100, "per_stay"))).toBe("42501");

    // El detalle por renglón es de uso interno (lo invoca la cotización security definer):
    // ni anon ni authenticated pueden ejecutarlo directo.
    expect(
      await expectSqlError(() =>
        asUser(ADMIN, async (c) => {
          await c.query("select * from public.room_stay_extras_quote($1, '2099-01-05'::date, '2099-01-06'::date)", [
            roomId,
          ]);
        }),
      ),
    ).toBe("42501");

    const { rows: asOther } = await asUser(OTHER, async (c) =>
      c.query("select count(*)::text as n from public.rate_extras where hotel_id = $1", [hotelId]),
    );
    expect(asOther[0].n).toBe("0");
    const { rows: asAdmin } = await asUser(ADMIN, async (c) =>
      c.query("select count(*)::text as n from public.rate_extras where hotel_id = $1 and archived_at is null", [
        hotelId,
      ]),
    );
    expect(Number(asAdmin[0].n)).toBeGreaterThanOrEqual(3);
  });

  it("validaciones: duplicado activo, modo inválido e importe negativo; al archivar se puede recrear el nombre", async () => {
    expect(
      await expectSqlError(() => createExtra(ADMIN, rateId, "limpieza", 100, "per_night")),
    ).toBe("23505");
    expect(
      await expectSqlError(() => createExtra(ADMIN, rateId, "Modo malo", 100, "per_person")),
    ).toBe("23514");
    expect(
      await expectSqlError(() => createExtra(ADMIN, rateId, "Negativo", -5, "per_stay")),
    ).toBe("23514");

    await asUserCommitting(ADMIN, (c) => c.query("select public.archive_rate_extra($1)", [nightExtraId]));
    const recreated = await createExtra(ADMIN, rateId, "Limpieza", 500000, "per_night");
    expect(recreated).toBeTruthy();
    expect(recreated).not.toBe(nightExtraId);
    nightExtraId = recreated;
  });

  it("editar un extra cambia la cotización desde ese momento", async () => {
    const editableId = await createExtra(ADMIN, rateId, "Extra editable", 100000, "per_night");
    await asUserCommitting(ADMIN, (c) =>
      c.query("select public.update_rate_extra($1, 'Extra editable', 700000, 'per_night')", [editableId]),
    );
    const q = await quote(roomId, "2099-01-05", "2099-01-06", 1);
    // 10000 noche + 250000 estadía + 500000 limpieza + 700000 editable.
    expect(q.total_cents).toBe(1460000);
    await asUserCommitting(ADMIN, (c) => c.query("select public.archive_rate_extra($1)", [editableId]));
  });

  it("una promo con descuento no descuenta los extras", async () => {
    const promoId = await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `select public.save_promo($1, null, 'Promo extras', 'discount', null, null, 'extra_at_rate', 10, 'stay', null, null, 0, null, '{}') as id`,
        [hotelId],
      );
      return rows[0].id;
    });
    try {
      const q = await quote(roomId, "2099-01-05", "2099-01-06", 1);
      expect(q.promo_name).toBe("Promo extras");
      expect(q.normal_cents).toBe(10000);
      expect(q.extras_per_stay_cents).toBe(250000);
      expect(q.extras_per_night_cents).toBe(500000);
      // Noche con 10% dto (9000) + extras enteros (750000).
      expect(q.total_cents).toBe(759000);
    } finally {
      await client.query("update public.promos set archived_at = now() where id = $1", [promoId]);
    }
  });
});
