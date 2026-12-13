import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asServiceCommitting, superuserClient } from "./helpers";
import { createHotel } from "./fixtures";

/**
 * Reserva web con habitaciones del mismo tipo a precios distintos (0122,
 * D-204): «desde» con las libres y se asigna primero la más barata libre.
 */

let client: Client;
let hotelId: string;
let categoryId: string;
let expensive: string; // primera en el orden manual, $200 por tarifa propia
let cheap: string; // segunda en el orden, $100 (la del tipo)

async function webBooking(email: string): Promise<{ room: string; price: number }> {
  const id = await asServiceCommitting(async (c) => {
    const r = await c.query<{ id: string }>(
      `select public.create_web_booking_server(
         $1::uuid, '2099-07-01'::date, '2099-07-03'::date, $2::uuid, 1,
         'Huésped Web', $3, '', null
       ) as id`,
      [hotelId, categoryId, email],
    );
    return r.rows[0].id;
  });
  const { rows } = await client.query<{ room_id: string; price_cents: number }>(
    "select room_id, price_cents from public.booking_rooms where booking_id = $1",
    [id],
  );
  return { room: rows[0].room_id, price: rows[0].price_cents };
}

async function quote(): Promise<number> {
  return asAnon(async (c) => {
    const { rows } = await c.query<{ adults: number; total_cents: number }>(
      "select adults, total_cents from public.public_category_quotes($1, '2099-07-01', '2099-07-03', 1)",
      [hotelId],
    );
    return rows.find((r) => r.adults === 0)!.total_cents;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  hotelId = await createHotel(client, "web-mas-barata", "Hotel Más Barata");
  await client.query("update public.hotels set weekend_nights = '{}', published = true where id = $1", [hotelId]);
  categoryId = (
    await client.query<{ id: string }>(
      `insert into public.room_categories (hotel_id, code, name, base_price_cents, max_occupancy)
       values ($1, 'doble', 'Doble', 10000, 2) returning id`,
      [hotelId],
    )
  ).rows[0].id;
  const rate = (
    await client.query<{ id: string }>(
      `insert into public.rates (hotel_id, name, night_cents, extra_guest_cents, currency)
       values ($1, 'Doble vista', 20000, 0, 'ARS') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  expensive = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order, rate_id)
       values ($1, $2, 'A-1', 1, $3) returning id`,
      [hotelId, categoryId, rate],
    )
  ).rows[0].id;
  cheap = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code, sort_order) values ($1, $2, 'A-2', 2) returning id`,
      [hotelId, categoryId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.end();
});

describe("web: la más barata libre (0122)", () => {
  it("muestra y asigna la más barata; ocupada, la siguiente, y lo mostrado es lo cobrado", async () => {
    expect(await quote()).toBe(20000);
    const first = await webBooking("uno@demo.local");
    expect(first).toEqual({ room: cheap, price: 20000 });

    // La barata quedó ocupada: la estimación pasa a la cara, que es la que se asigna.
    expect(await quote()).toBe(40000);
    const second = await webBooking("dos@demo.local");
    expect(second).toEqual({ room: expensive, price: 40000 });

    // Ninguna libre: se muestra la más barata del tipo (la web lo marca sin disponibilidad).
    expect(await quote()).toBe(20000);
  });
});
