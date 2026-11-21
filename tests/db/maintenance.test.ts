import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;

const USER_ADMIN_A = "11111111-ffff-4fff-8fff-bbbbbbbbbbbb";
const USER_ADMIN_B = "22222222-eeee-4eee-8eee-bbbbbbbbbbbb";
const USER_RECEP_A = "33333333-dddd-4ddd-8ddd-bbbbbbbbbbbb";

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

  await createUser(USER_ADMIN_A, "maint-a@demo.local");
  await createUser(USER_ADMIN_B, "maint-b@demo.local");
  await createUser(USER_RECEP_A, "maint-rec@demo.local");

  hotelA = await createHotel(client, "maint-a", "Hotel Mant A");
  hotelB = await createHotel(client, "maint-b", "Hotel Mant B");
  await addMember(client, hotelA, USER_ADMIN_A, "hotel_admin");
  await addMember(client, hotelB, USER_ADMIN_B, "hotel_admin");
  await addMember(client, hotelA, USER_RECEP_A, "reception");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.maintenance_tickets where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_ADMIN_B, USER_RECEP_A],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [USER_ADMIN_A, USER_ADMIN_B, USER_RECEP_A],
  ]);
  await client.end();
});

describe("mantenimiento", () => {
  it("el administrador registra una incidencia", async () => {
    const id = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into public.maintenance_tickets (hotel_id, description, priority)
         values ($1, 'Aire acondicionado roto', 'high') returning id`,
        [hotelA],
      );
      return r.rows[0].id;
    });
    expect(id).toBeTruthy();
  });

  it("recepción no puede registrar incidencias", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_RECEP_A, (c) =>
        c.query(
          `insert into public.maintenance_tickets (hotel_id, description)
           values ($1, 'Intento')`,
          [hotelA],
        ),
      ),
    );
    expect(code).toBe("42501");
  });

  it("el administrador cambia el estado de una incidencia", async () => {
    const ticket = await client.query<{ id: string }>(
      `insert into public.maintenance_tickets (hotel_id, description)
       values ($1, 'Cambiar foco') returning id`,
      [hotelA],
    );

    const affected = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query(
        `update public.maintenance_tickets set status = 'in_progress' where id = $1`,
        [ticket.rows[0].id],
      );
      return r.rowCount ?? 0;
    });
    expect(affected).toBe(1);
  });

  it("el administrador A no ve las incidencias del hotel B", async () => {
    await client.query(
      `insert into public.maintenance_tickets (hotel_id, description)
       values ($1, 'Del otro hotel')`,
      [hotelB],
    );

    const count = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*) from public.maintenance_tickets where hotel_id = $1",
        [hotelB],
      );
      return Number(r.rows[0].count);
    });
    expect(count).toBe(0);
  });
});
