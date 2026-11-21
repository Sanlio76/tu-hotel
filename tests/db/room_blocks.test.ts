import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let roomA: string;
let roomB: string;

const USER_ADMIN_A = "11111111-aaaa-4aaa-8aaa-111111111111";
const USER_ADMIN_B = "22222222-bbbb-4bbb-8bbb-222222222222";
const USER_RECEP_A = "33333333-cccc-4ccc-8ccc-333333333333";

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

  await createUser(USER_ADMIN_A, "blocks-a@demo.local");
  await createUser(USER_ADMIN_B, "blocks-b@demo.local");
  await createUser(USER_RECEP_A, "blocks-rec@demo.local");

  hotelA = await createHotel(client, "blocks-test-a", "Hotel Bloques A");
  hotelB = await createHotel(client, "blocks-test-b", "Hotel Bloques B");

  await addMember(client, hotelA, USER_ADMIN_A, "hotel_admin");
  await addMember(client, hotelB, USER_ADMIN_B, "hotel_admin");
  await addMember(client, hotelA, USER_RECEP_A, "reception");

  const ra = await client.query<{ id: string }>(
    `insert into public.rooms (hotel_id, code) values ($1, '101') returning id`,
    [hotelA],
  );
  const rb = await client.query<{ id: string }>(
    `insert into public.rooms (hotel_id, code) values ($1, '201') returning id`,
    [hotelB],
  );
  roomA = ra.rows[0].id;
  roomB = rb.rows[0].id;

  // Bloque comprometido en B para la prueba de aislamiento de lectura.
  await client.query(
    `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
     values ($1, $2, 'Mantenimiento', '2026-12-01', '2026-12-03')`,
    [hotelB, roomB],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.room_blocks where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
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

describe("bloqueos de disponibilidad", () => {
  it("el administrador crea un bloqueo de una habitación", async () => {
    const id = await asUser(USER_ADMIN_A, async (c) => {
      const result = await c.query<{ id: string }>(
        `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
         values ($1, $2, 'Uso propio', '2026-12-10', '2026-12-12') returning id`,
        [hotelA, roomA],
      );
      return result.rows[0].id;
    });

    expect(id).toBeTruthy();
  });

  it("permite bloquear todo el hotel (room_id NULL)", async () => {
    await expect(
      asUser(USER_ADMIN_A, async (c) => {
        await c.query(
          `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
           values ($1, null, 'Cierre', '2026-12-20', '2026-12-22')`,
          [hotelA],
        );
      }),
    ).resolves.toBeUndefined();
  });

  it("recepción no puede crear bloqueos (solo rooms.view)", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_RECEP_A, async (c) => {
        await c.query(
          `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
           values ($1, $2, 'Intento', '2026-12-25', '2026-12-26')`,
          [hotelA, roomA],
        );
      }),
    );
    expect(code).toBe("42501");
  });

  it("no se puede insertar un bloqueo para otro hotel", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN_A, async (c) => {
        await c.query(
          `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
           values ($1, null, 'Intrusión', '2026-12-25', '2026-12-26')`,
          [hotelB],
        );
      }),
    );
    expect(code).toBe("42501");
  });

  it("un bloqueo no puede apuntar a una habitación de otro hotel", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN_A, async (c) => {
        await c.query(
          `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
           values ($1, $2, 'Mezcla', '2026-12-25', '2026-12-26')`,
          [hotelA, roomB],
        );
      }),
    );
    expect(code).toBe("23503");
  });

  it("el administrador A no ve los bloqueos del hotel B", async () => {
    const count = await asUser(USER_ADMIN_A, async (c) => {
      const result = await c.query<{ count: string }>(
        `select count(*) from public.room_blocks where hotel_id = $1`,
        [hotelB],
      );
      return Number(result.rows[0].count);
    });
    expect(count).toBe(0);
  });
});
