import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Tarifas, etapa 3: promos, combos y estadía mínima (0119, D-199, E.131).
 * Precio base 10000 por noche, persona extra 3000, sin fin de semana
 * (el hotel de prueba no tiene noches de fin de semana).
 */

let client: Client;
let hotelId: string;
let otherHotelId: string;
let categoryId: string;
let rateId: string;
let otherRateId: string;
let room: string;
let roomOwn: string;
const promoIds: string[] = [];

const ADMIN = "f1111111-1111-4111-8111-111111111111";
const RECEP = "f2222222-2222-4222-8222-222222222222";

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

type Quote = { total_cents: number; normal_cents: number; promo_name: string | null };

async function quote(
  roomId: string,
  checkIn: string,
  checkOut: string,
  adults: number | null = null,
  bookedOn: string | null = null,
): Promise<Quote> {
  const { rows } = await client.query<Quote>(
    "select * from public.room_stay_quote($1, $2::date, $3::date, $4, $5::date)",
    [roomId, checkIn, checkOut, adults, bookedOn],
  );
  return rows[0];
}

type PromoInput = {
  id?: string | null;
  name: string;
  kind: "package" | "discount";
  nights?: number | null;
  price?: number | null;
  extra?: string;
  percent?: number | null;
  basis?: "stay" | "booking";
  starts?: string | null;
  ends?: string | null;
  priority?: number;
  minNights?: number | null;
  rateIds?: string[];
};

async function savePromo(userId: string, p: PromoInput): Promise<string> {
  const id = await asUserCommitting(userId, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `select public.save_promo($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11::date, $12, $13, $14::uuid[]) as id`,
      [
        hotelId,
        p.id ?? null,
        p.name,
        p.kind,
        p.nights ?? null,
        p.price ?? null,
        p.extra ?? "extra_at_rate",
        p.percent ?? null,
        p.basis ?? "stay",
        p.starts ?? null,
        p.ends ?? null,
        p.priority ?? 0,
        p.minNights ?? null,
        p.rateIds ?? [],
      ],
    );
    return rows[0].id;
  });
  promoIds.push(id);
  return id;
}

async function archiveAll() {
  await client.query(
    "update public.promos set archived_at = now() where hotel_id = $1 and archived_at is null",
    [hotelId],
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "promo-admin@demo.local");
  await createUser(RECEP, "promo-recep@demo.local");
  hotelId = await createHotel(client, "promo-hotel", "Hotel Promos");
  otherHotelId = await createHotel(client, "promo-otro", "Hotel Promos Otro");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  await client.query("update public.hotels set weekend_nights = '{}' where id = $1", [hotelId]);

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
  const otherCat = (
    await client.query<{ rate_id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 9000, 4) returning rate_id`,
      [otherHotelId],
    )
  ).rows[0];
  otherRateId = (
    await client.query<{ rate_id: string }>(
      "select rate_id from public.room_categories where hotel_id = $1",
      [otherHotelId],
    )
  ).rows[0].rate_id;
  void otherCat;

  room = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'P-1') returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
  roomOwn = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, base_price_cents)
       values ($1, $2, 'P-2', 20000) returning id`,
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

describe("promos y combos (0119)", () => {
  it("sin promos, el precio es el normal", async () => {
    expect(await quote(room, "2099-01-01", "2099-01-04")).toEqual({
      total_cents: 30000,
      normal_cents: 30000,
      promo_id: null,
      promo_name: null,
      // 0137: columnas de extras (sin extras cargados, en cero).
      extras_per_stay_cents: 0,
      extras_per_night_cents: 0,
    } as unknown as Quote);
  });

  it("descuento por porcentaje, también sobre la persona extra", async () => {
    await savePromo(ADMIN, { name: "Diez off", kind: "discount", percent: 10 });
    expect((await quote(room, "2099-01-01", "2099-01-04")).total_cents).toBe(27000);
    expect((await quote(room, "2099-01-01", "2099-01-04", 2)).total_cents).toBe(
      Math.round((30000 + 9000) * 0.9),
    );
    await archiveAll();
  });

  it("paquete: noches de más a tarifa normal (por defecto), repetir o solo exacto", async () => {
    const id = await savePromo(ADMIN, { name: "Combo 2", kind: "package", nights: 2, price: 15000 });
    // Menos noches que el paquete: no aplica.
    expect((await quote(room, "2099-01-01", "2099-01-02")).promo_name).toBeNull();
    // 3 noches = paquete + 1 noche normal; persona extra aparte.
    expect((await quote(room, "2099-01-01", "2099-01-04")).total_cents).toBe(25000);
    expect((await quote(room, "2099-01-01", "2099-01-03", 2)).total_cents).toBe(15000 + 6000);

    await savePromo(ADMIN, { id, name: "Combo 2", kind: "package", nights: 2, price: 15000, extra: "repeat_package" });
    expect((await quote(room, "2099-01-01", "2099-01-06")).total_cents).toBe(15000 * 2 + 10000);

    await savePromo(ADMIN, { id, name: "Combo 2", kind: "package", nights: 2, price: 15000, extra: "exact_only" });
    expect((await quote(room, "2099-01-01", "2099-01-04")).promo_name).toBeNull();
    expect((await quote(room, "2099-01-01", "2099-01-03")).total_cents).toBe(15000);
    await archiveAll();
  });

  it("fechas por estadía o por día de reserva; al vencer vuelve la tarifa normal", async () => {
    await savePromo(ADMIN, {
      name: "Enero",
      kind: "discount",
      percent: 50,
      starts: "2099-01-01",
      ends: "2099-01-31",
    });
    expect((await quote(room, "2099-01-10", "2099-01-11")).total_cents).toBe(5000);
    expect((await quote(room, "2099-02-01", "2099-02-02")).total_cents).toBe(10000);
    await archiveAll();

    await savePromo(ADMIN, {
      name: "Reservá en diciembre",
      kind: "discount",
      percent: 20,
      basis: "booking",
      starts: "2098-12-01",
      ends: "2098-12-31",
    });
    expect((await quote(room, "2099-03-01", "2099-03-02", null, "2098-12-15")).total_cents).toBe(8000);
    expect((await quote(room, "2099-03-01", "2099-03-02", null, "2099-01-02")).total_cents).toBe(10000);
    await archiveAll();
  });

  it("con dos promos a la vez gana la de más prioridad", async () => {
    await savePromo(ADMIN, { name: "Baja", kind: "discount", percent: 50, priority: 1 });
    await savePromo(ADMIN, { name: "Alta", kind: "discount", percent: 10, priority: 5 });
    const q = await quote(room, "2099-01-01", "2099-01-02");
    expect(q.promo_name).toBe("Alta");
    expect(q.total_cents).toBe(9000);
    await archiveAll();
  });

  it("mínimo de noches de la promo y alcance por tarifa", async () => {
    await savePromo(ADMIN, {
      name: "Larga",
      kind: "discount",
      percent: 30,
      minNights: 3,
      rateIds: [rateId],
    });
    expect((await quote(room, "2099-01-01", "2099-01-03")).promo_name).toBeNull();
    expect((await quote(room, "2099-01-01", "2099-01-04")).promo_name).toBe("Larga");
    // Habitación con precio propio: solo promos para todas las tarifas.
    expect((await quote(roomOwn, "2099-01-01", "2099-01-04")).promo_name).toBeNull();
    await archiveAll();
  });

  it("la reserva del panel cobra con la promo y la registra", async () => {
    const promoId = await savePromo(ADMIN, { name: "Panel", kind: "discount", percent: 25 });
    const bookingId = await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `select public.create_booking($1, '2099-04-01', '2099-04-03', $2::uuid[],
           p_guest_name => 'Huésped Promo') as id`,
        [hotelId, [room]],
      );
      return rows[0].id;
    });
    const line = await client.query(
      "select price_cents, promo_id from public.booking_rooms where booking_id = $1",
      [bookingId],
    );
    expect(line.rows[0]).toMatchObject({ price_cents: 15000, promo_id: promoId });
    await archiveAll();
  });

  it("permisos, auditoría y aislamiento", async () => {
    const perm = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query(
          "select public.save_promo($1, null, 'X', 'discount', null, null, null, 10, 'stay', null, null, 0, null, '{}')",
          [hotelId],
        ),
      ),
    );
    expect(perm).toBe("42501");
    const foreign = await expectSqlError(() =>
      savePromo(ADMIN, { name: "Ajena", kind: "discount", percent: 10, rateIds: [otherRateId] }),
    );
    expect(foreign).toBe("23514");
    const seen = await asUser(RECEP, async (c) =>
      (await c.query("select id from public.promos where hotel_id = $1", [hotelId])).rowCount,
    );
    expect(seen).toBeGreaterThan(0);
    const audit = await client.query(
      "select count(*)::int n from public.audit_log where hotel_id = $1 and entity = 'promo'",
      [hotelId],
    );
    expect(audit.rows[0].n).toBeGreaterThanOrEqual(promoIds.length);
  });

  it("prioridad 0–10 (0138): límites aceptados; 11 y -1 rechazados por la RPC y por el CHECK", async () => {
    const lo = await savePromo(ADMIN, { name: "Prio cero", kind: "discount", percent: 10, priority: 0 });
    const hi = await savePromo(ADMIN, { name: "Prio diez", kind: "discount", percent: 10, priority: 10 });
    expect(lo).toBeTruthy();
    expect(hi).toBeTruthy();

    expect(
      await expectSqlError(() => savePromo(ADMIN, { name: "Prio once", kind: "discount", percent: 10, priority: 11 })),
    ).toBe("23514");
    expect(
      await expectSqlError(() => savePromo(ADMIN, { name: "Prio menos uno", kind: "discount", percent: 10, priority: -1 })),
    ).toBe("23514");

    // El CHECK también corta por fuera de la RPC (update e insert directo, también archivadas).
    expect(
      await expectSqlError(() => client.query("update public.promos set priority = 11 where id = $1", [lo])),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        client.query(
          `insert into public.promos (hotel_id, name, kind, discount_percent, priority, archived_at)
           values ($1, 'Prio archivada mala', 'discount', 10, -1, now())`,
          [hotelId],
        ),
      ),
    ).toBe("23514");
    await archiveAll();
  });

  it("la web pública recibe la estimación con la promo", async () => {
    await savePromo(ADMIN, { name: "Web", kind: "discount", percent: 10 });
    const rows = await asAnon(async (c) =>
      (
        await c.query<{ adults: number; total_cents: number; normal_cents: number; promo_name: string }>(
          "select * from public.public_category_quotes($1, '2099-05-01', '2099-05-03', 2)",
          [hotelId],
        )
      ).rows,
    );
    const byAdults = new Map(rows.map((r) => [r.adults, r]));
    expect(byAdults.get(0)).toMatchObject({ total_cents: 18000, normal_cents: 20000, promo_name: "Web" });
    expect(byAdults.get(2)?.total_cents).toBe(Math.round((20000 + 6000) * 0.9));
    await archiveAll();
  });
});

describe("estadía mínima (0119)", () => {
  it("por tarifa", async () => {
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_rate_min_nights($1, 3)", [rateId]));
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query(
          `select public.create_booking($1, '2099-06-01', '2099-06-03', $2::uuid[], p_guest_name => 'Corta')`,
          [hotelId, [room]],
        ),
      ),
    );
    expect(code).toBe("23514");
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_rate_min_nights($1, null)", [rateId]));
  });

  it("por fechas especiales: vale si alguna noche cae en el rango", async () => {
    const id = await asUserCommitting(ADMIN, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        "select public.create_stay_restriction($1, 'Fin de año', '2099-12-30', '2099-12-31', 3) as id",
        [hotelId],
      );
      return rows[0].id;
    });
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query(
          `select public.create_booking($1, '2099-12-29', '2099-12-31', $2::uuid[], p_guest_name => 'Año nuevo')`,
          [hotelId, [room]],
        ),
      ),
    );
    expect(code).toBe("23514");
    // Fuera del rango, sin mínimo.
    await asUserCommitting(ADMIN, (c) =>
      c.query(
        `select public.create_booking($1, '2099-12-27', '2099-12-28', $2::uuid[], p_guest_name => 'Antes')`,
        [hotelId, [room]],
      ),
    );
    await asUserCommitting(ADMIN, (c) => c.query("select public.archive_stay_restriction($1)", [id]));
    await asUserCommitting(ADMIN, (c) =>
      c.query(
        `select public.create_booking($1, '2099-12-30', '2099-12-31', $2::uuid[], p_guest_name => 'Después')`,
        [hotelId, [room]],
      ),
    );
  });
});
