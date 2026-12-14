import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Precio escrito en un tipo de habitación (0123, D-205): con tarifa propia la
 * cambia; con una compartida crea o reusa la propia del tipo y la compartida no
 * cambia. Pide rates.edit y queda auditado.
 */

let client: Client;
let hotelId: string;
let doble: string;
let triple: string;
let dobleAuto: string;
let shared: string;
let room: string;

const ADMIN = "b1111111-1111-4111-8111-111111111111";
const RECEP = "b2222222-2222-4222-8222-222222222222";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario', false) on conflict (id) do nothing`,
    [id],
  );
}

async function setPrice(userId: string, categoryId: string, night: number, extra = 0): Promise<string> {
  return asUserCommitting(userId, async (c) => {
    const { rows } = await c.query<{ id: string }>("select public.set_category_own_price($1, $2, $3) as id", [
      categoryId,
      night,
      extra,
    ]);
    return rows[0].id;
  });
}

async function category(id: string) {
  const { rows } = await client.query(
    `select c.rate_id, c.base_price_cents, r.name, r.night_cents, r.is_auto, r.auto_category_id
     from public.room_categories c join public.rates r on r.id = c.rate_id where c.id = $1`,
    [id],
  );
  return rows[0];
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "tipo-admin@demo.local");
  await createUser(RECEP, "tipo-recep@demo.local");
  hotelId = await createHotel(client, "precio-tipo", "Hotel Precio Tipo");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
  const mk = async (code: string, name: string, price: number) =>
    (
      await client.query<{ id: string }>(
        `insert into public.room_categories (hotel_id, code, name, base_price_cents, max_occupancy)
         values ($1, $2, $3, $4, 2) returning id`,
        [hotelId, code, name, price],
      )
    ).rows[0].id;
  doble = await mk("doble", "Doble", 1000000);
  triple = await mk("triple", "Triple", 1500000);
  dobleAuto = (await client.query("select rate_id from public.room_categories where id = $1", [doble])).rows[0].rate_id;
  shared = (
    await client.query<{ id: string }>(
      `insert into public.rates (hotel_id, name, night_cents, extra_guest_cents, currency)
       values ($1, 'Temporada alta', 2000000, 0, 'ARS') returning id`,
      [hotelId],
    )
  ).rows[0].id;
  // Los dos tipos usan la tarifa compartida.
  await client.query("update public.room_categories set rate_id = $1 where hotel_id = $2", [shared, hotelId]);
  room = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, 'T-1') returning id`,
      [hotelId, doble],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[ADMIN, RECEP]]);
  await client.end();
});

describe("precio escrito en el tipo (0123)", () => {
  it("con tarifa compartida: reusa la propia del tipo, la compartida y el otro tipo no cambian", async () => {
    const id = await setPrice(ADMIN, doble, 1300000, 200000);
    expect(id).toBe(dobleAuto);
    expect(await category(doble)).toMatchObject({
      rate_id: dobleAuto,
      base_price_cents: 1300000,
      night_cents: 1300000,
      is_auto: true,
      auto_category_id: doble,
    });
    const sharedNow = await client.query("select night_cents from public.rates where id = $1", [shared]);
    expect(sharedNow.rows[0].night_cents).toBe(2000000);
    expect(await category(triple)).toMatchObject({ rate_id: shared });
    const { rows } = await client.query("select night_cents, source from public.room_effective_price($1)", [room]);
    expect(rows[0]).toEqual({ night_cents: 1300000, source: "category_rate" });
  });

  it("con tarifa propia: le cambia el precio", async () => {
    await setPrice(ADMIN, doble, 1400000);
    expect(await category(doble)).toMatchObject({ rate_id: dobleAuto, night_cents: 1400000 });
  });

  it("si la propia estaba archivada, crea una nueva con el nombre del tipo", async () => {
    // La tarifa propia de Triple existe sin uso: se archiva y se pide un precio.
    await client.query(
      "update public.rates set archived_at = now() where auto_category_id = $1 and id <> $2",
      [triple, shared],
    );
    const id = await setPrice(ADMIN, triple, 1600000);
    expect(await category(triple)).toMatchObject({
      rate_id: id,
      night_cents: 1600000,
      name: "Tarifa Triple",
      auto_category_id: triple,
    });
  });

  it("pide permiso para cambiar tarifas y queda auditado", async () => {
    expect(await expectSqlError(() => setPrice(RECEP, doble, 1))).toBe("42501");
    const { rows } = await client.query(
      `select detail from public.audit_log
       where hotel_id = $1 and entity = 'room_category' and action = 'set_own_price' order by id`,
      [hotelId],
    );
    expect(rows).toHaveLength(3);
    expect(rows[0].detail).toMatchObject({
      before: { rate_id: shared, rate_name: "Temporada alta" },
      after: { rate_id: dobleAuto, night_cents: 1300000 },
      created_rate: false,
    });
    expect(rows[2].detail.created_rate).toBe(true);
  });
});
