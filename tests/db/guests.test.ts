import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;

const USER_ADMIN_A = "11111111-abcd-4bcd-8bcd-cccccccccccc";
const USER_RECEP_A = "22222222-abcd-4bcd-8bcd-cccccccccccc";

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

  await createUser(USER_ADMIN_A, "guests-a@demo.local");
  await createUser(USER_RECEP_A, "guests-rec@demo.local");

  hotelA = await createHotel(client, "guests-a", "Hotel Huéspedes A");
  hotelB = await createHotel(client, "guests-b", "Hotel Huéspedes B");
  await addMember(client, hotelA, USER_ADMIN_A, "hotel_admin");
  await addMember(client, hotelA, USER_RECEP_A, "reception");

  // Huésped persistente para las pruebas de edición.
  await client.query(
    `insert into public.guests (hotel_id, full_name, document, notes, preferences)
     values ($1, 'Juan Pérez', 'DNI 123', 'Prefiere piso bajo', 'No fumar')`,
    [hotelA],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.guests where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_RECEP_A],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_RECEP_A],
  ]);
  await client.end();
});

describe("ficha ampliada de huéspedes", () => {
  it("crea un huésped con documento, notas y preferencias", async () => {
    const id = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into public.guests (hotel_id, full_name, document, notes, preferences)
         values ($1, 'María López', 'DNI 456', 'Vegana', 'Habitación tranquila') returning id`,
        [hotelA],
      );
      return r.rows[0].id;
    });
    expect(id).toBeTruthy();
  });

  it("recepción edita la ficha del huésped", async () => {
    const affected = await asUser(USER_RECEP_A, async (c) => {
      const r = await c.query(
        `update public.guests set notes = 'Alergia al polvo' where hotel_id = $1 and full_name = 'Juan Pérez'`,
        [hotelA],
      );
      return r.rowCount ?? 0;
    });
    expect(affected).toBe(1);
  });

  it("el administrador A no ve los huéspedes del hotel B", async () => {
    await client.query(
      `insert into public.guests (hotel_id, full_name) values ($1, 'Del otro hotel')`,
      [hotelB],
    );

    const count = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*) from public.guests where hotel_id = $1",
        [hotelB],
      );
      return Number(r.rows[0].count);
    });
    expect(count).toBe(0);
  });
});
