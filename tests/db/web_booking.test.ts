import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnonCommitting, expectSqlError, superuserClient } from "./helpers";

let client: Client;
let hotelPub: string;
let hotelPriv: string;
let catDoble: string;
let room101: string;
let room102: string;
let room103: string;

beforeAll(async () => {
  client = await superuserClient();

  hotelPub = (
    await client.query(
      `insert into public.hotels (slug, name, status, published)
       values ('web-pub', 'Web Público', 'active', true) returning id`,
    )
  ).rows[0].id;
  hotelPriv = (
    await client.query(
      `insert into public.hotels (slug, name, status, published)
       values ('web-priv', 'Web Privado', 'active', false) returning id`,
    )
  ).rows[0].id;

  catDoble = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, name, code, base_price_cents)
       values ($1, 'Doble', 'doble', 50000) returning id`,
      [hotelPub],
    )
  ).rows[0].id;

  room101 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '101') returning id`,
      [hotelPub, catDoble],
    )
  ).rows[0].id;
  room102 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '102') returning id`,
      [hotelPub, catDoble],
    )
  ).rows[0].id;
  room103 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '103') returning id`,
      [hotelPub, catDoble],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.guests where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  await client.query("delete from public.room_categories where hotel_id = any($1::uuid[])", [
    [hotelPub, hotelPriv],
  ]);
  // Los hoteles no se borran: audit_log los referencia con ON DELETE RESTRICT.
  await client.end();
});

function webBooking(
  overrides: Partial<{
    hotelId: string;
    email: string;
    rooms: number;
    categoryId: string;
    checkIn: string;
    checkOut: string;
    ip: string | null;
  }> = {},
) {
  return asAnonCommitting(async (c) => {
    const ip = overrides.ip ?? null;
    await c.query("select set_config('request.headers', $1, true)", [
      JSON.stringify(
        ip
          ? { "x-nf-client-connection-ip": ip, "x-forwarded-for": "198.51.100.77" }
          : {},
      ),
    ]);

    const r = await c.query<{ id: string }>(
      `select public.create_web_booking(
         $1::uuid, $2::date, $3::date, $4::uuid, $5::integer, $6::text, $7::text, $8::text, null
       ) as id`,
      [
        overrides.hotelId ?? hotelPub,
        overrides.checkIn ?? "2027-08-01",
        overrides.checkOut ?? "2027-08-03",
        overrides.categoryId ?? catDoble,
        overrides.rooms ?? 1,
        "Huésped Web",
        overrides.email ?? "web@demo.local",
        "+54 9 11 0000",
      ],
    );
    return r.rows[0].id;
  });
}

describe("solicitud de reserva web (anónimo)", () => {
  it("crea una reserva pendiente con origen web y vencimiento", async () => {
    const id = await webBooking();

    const r = await client.query<{ status: string; origin: string; expires_at: string | null }>(
      "select status, origin, expires_at from public.bookings where id = $1",
      [id],
    );
    const booking = r.rows[0];

    expect(booking.status).toBe("pending");
    expect(booking.origin).toBe("web");
    expect(booking.expires_at).not.toBeNull();
  });

  it("rechaza un hotel no publicado", async () => {
    const code = await expectSqlError(() => webBooking({ hotelId: hotelPriv }));
    expect(code).toBe("42501");
  });

  it("rechaza un email inválido", async () => {
    const code = await expectSqlError(() => webBooking({ email: "no-es-email" }));
    expect(code).toBe("23514");
  });

  it("rechaza si no hay suficientes habitaciones", async () => {
    const booking = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out)
       values ($1, 'B-FULL', '2027-08-10', '2027-08-12') returning id`,
      [hotelPub],
    );
    for (const room of [room101, room102, room103]) {
      await client.query(
        `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
         values ($1, $2, $3, '2027-08-10', '2027-08-12', 'confirmed')`,
        [booking.rows[0].id, hotelPub, room],
      );
    }

    const code = await expectSqlError(() =>
      webBooking({ checkIn: "2027-08-10", checkOut: "2027-08-12", rooms: 1, email: "sinhabitaciones@demo.local" }),
    );
    expect(code).toBe("23P01");
  });

  it("permite repetir el email (el antiabuso es por IP, D-108)", async () => {
    await webBooking({ email: "frecuencia@demo.local", checkIn: "2027-08-20", checkOut: "2027-08-22" });

    const id = await webBooking({
      email: "frecuencia@demo.local",
      checkIn: "2027-08-24",
      checkOut: "2027-08-26",
    });
    expect(id).toBeTruthy();
  });

  it("guarda la IP de la solicitud", async () => {
    const id = await webBooking({
      ip: "203.0.113.10",
      email: "ip-guarda@demo.local",
      checkIn: "2027-09-01",
      checkOut: "2027-09-02",
    });

    const r = await client.query<{ ip_address: string | null }>(
      "select ip_address from public.bookings where id = $1",
      [id],
    );
    expect(r.rows[0].ip_address).toBe("203.0.113.10");
  });

  it("limita la frecuencia por IP", async () => {
    const dates = [
      ["2027-09-03", "2027-09-04"],
      ["2027-09-05", "2027-09-06"],
      ["2027-09-07", "2027-09-08"],
      ["2027-09-09", "2027-09-10"],
      ["2027-09-11", "2027-09-12"],
    ];

    for (let i = 0; i < dates.length; i++) {
      await webBooking({
        ip: "203.0.113.99",
        email: `ip-lim-${i}@demo.local`,
        checkIn: dates[i][0],
        checkOut: dates[i][1],
      });
    }

    const code = await expectSqlError(() =>
      webBooking({
        ip: "203.0.113.99",
        email: "ip-lim-extra@demo.local",
        checkIn: "2027-09-13",
        checkOut: "2027-09-14",
      }),
    );
    expect(code).toBe("23514");
  });

  it("ignora un X-Forwarded-For falso", async () => {
    const id = await webBooking({
      ip: "203.0.113.44",
      email: "xff-falso@demo.local",
      checkIn: "2027-09-15",
      checkOut: "2027-09-16",
    });

    const r = await client.query<{ ip_address: string | null }>(
      "select ip_address from public.bookings where id = $1",
      [id],
    );
    expect(r.rows[0].ip_address).toBe("203.0.113.44");
  });

  it("no acepta p_ip como parámetro de la RPC", async () => {
    const code = await expectSqlError(() =>
      asAnonCommitting((c) =>
        c.query(
          `select public.create_web_booking(
             $1::uuid, $2::date, $3::date, $4::uuid, 1,
             'Huésped Web', 'spoof@demo.local', '+54 9 11 0000', null, '203.0.113.200'
           )`,
          [hotelPub, "2027-09-17", "2027-09-18", catDoble],
        ),
      ),
    );
    // Sin firma con p_ip: la llamada no resuelve (42883) o el valor no castea
    // al entero esperado (22P02 según versión de Postgres). Nunca acepta la IP.
    expect(["42883", "22P02"]).toContain(code);
  });
});
