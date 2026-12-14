import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let catA: string;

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

  await createUser(USER_ADMIN_A, "rooms-a@demo.local");
  await createUser(USER_ADMIN_B, "rooms-b@demo.local");
  await createUser(USER_RECEP_A, "rooms-rec@demo.local");

  hotelA = await createHotel(client, "rooms-test-a", "Hotel Habitaciones A");
  hotelB = await createHotel(client, "rooms-test-b", "Hotel Habitaciones B");

  await addMember(client, hotelA, USER_ADMIN_A, "hotel_admin");
  await addMember(client, hotelB, USER_ADMIN_B, "hotel_admin");
  await addMember(client, hotelA, USER_RECEP_A, "reception");

  // Datos comprometidos (superusuario, sin RLS): base para las aserciones.
  const cat = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code)
     values ($1, 'Doble', 'doble') returning id`,
    [hotelA],
  );
  catA = cat.rows[0].id;

  await client.query(
    `insert into public.rooms (hotel_id, category_id, code)
     values ($1, $2, '101'), ($1, $2, '202')`,
    [hotelA, catA],
  );
  await client.query(
    `insert into public.room_categories (hotel_id, name, code)
     values ($1, 'Suite', 'suite')`,
    [hotelB],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.room_categories where hotel_id = any($1::uuid[])", [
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

describe("categorías y habitaciones", () => {
  it("el administrador del hotel A crea categoría y habitación", async () => {
    const result = await asUser(USER_ADMIN_A, async (c) => {
      const cat = await c.query<{ id: string }>(
        `insert into public.room_categories (hotel_id, name, code, base_price_cents)
         values ($1, 'Familiar', 'familiar', 180000) returning id`,
        [hotelA],
      );
      const room = await c.query<{ code: string }>(
        `insert into public.rooms (hotel_id, category_id, code)
         values ($1, $2, '303') returning code`,
        [hotelA, cat.rows[0].id],
      );
      return room.rows[0].code;
    });

    expect(result).toBe("303");
  });

  it("el código de habitación es único dentro del hotel", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN_A, async (c) => {
        await c.query(
          `insert into public.rooms (hotel_id, code) values ($1, '202')`,
          [hotelA],
        );
      }),
    );

    expect(code).toBe("23505");
  });

  it("permite el mismo número de habitación en otro hotel", async () => {
    await expect(
      asUser(USER_ADMIN_B, async (c) => {
        await c.query(
          `insert into public.rooms (hotel_id, code) values ($1, '202')`,
          [hotelB],
        );
      }),
    ).resolves.toBeUndefined();
  });

  it("el administrador del hotel A no ve las categorías del hotel B", async () => {
    const count = await asUser(USER_ADMIN_A, async (c) => {
      const result = await c.query<{ count: string }>(
        `select count(*) from public.room_categories where hotel_id = $1`,
        [hotelB],
      );
      return Number(result.rows[0].count);
    });

    expect(count).toBe(0);
  });

  it("recepción puede ver habitaciones pero no crearlas", async () => {
    const visible = await asUser(USER_RECEP_A, async (c) => {
      const result = await c.query<{ count: string }>(
        `select count(*) from public.rooms where hotel_id = $1`,
        [hotelA],
      );
      return Number(result.rows[0].count);
    });
    expect(visible).toBeGreaterThan(0);

    const code = await expectSqlError(() =>
      asUser(USER_RECEP_A, async (c) => {
        await c.query(
          `insert into public.rooms (hotel_id, code) values ($1, '999')`,
          [hotelA],
        );
      }),
    );
    expect(code).toBe("42501");
  });

  it("no se puede insertar una habitación para otro hotel", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN_A, async (c) => {
        await c.query(
          `insert into public.rooms (hotel_id, code) values ($1, 'intruso')`,
          [hotelB],
        );
      }),
    );
    expect(code).toBe("42501");
  });

  it("dar de baja una habitación es una edición que recepción no puede hacer", async () => {
    const affected = await asUser(USER_RECEP_A, async (c) => {
      const result = await c.query(
        `update public.rooms set status = 'inactive' where hotel_id = $1 and code = '101'`,
        [hotelA],
      );
      return result.rowCount ?? 0;
    });
    expect(affected).toBe(0);
  });
});

describe("foto por habitación (0125, E.136)", () => {
  it("el administrador carga una foto https en una habitación de su hotel", async () => {
    const photo = await asUser(USER_ADMIN_A, async (c) => {
      const result = await c.query<{ photo_url: string }>(
        `update public.rooms set photo_url = 'https://ejemplo.test/101.jpg'
         where hotel_id = $1 and code = '101' returning photo_url`,
        [hotelA],
      );
      return result.rows.map((r) => r.photo_url);
    });
    expect(photo).toEqual(["https://ejemplo.test/101.jpg"]);
  });

  it("rechaza una foto que no es http/https o es demasiado larga", async () => {
    for (const bad of ["javascript:alert(1)", "ftp://ejemplo.test/a.jpg", `https://ejemplo.test/${"a".repeat(500)}`]) {
      const code = await expectSqlError(() =>
        asUser(USER_ADMIN_A, (c) =>
          c.query(`update public.rooms set photo_url = $2 where hotel_id = $1 and code = '101'`, [hotelA, bad]),
        ),
      );
      expect(code).toBe("23514");
    }
  });

  it("recepción y el administrador de otro hotel no cambian la foto", async () => {
    for (const user of [USER_RECEP_A, USER_ADMIN_B]) {
      const affected = await asUser(user, async (c) => {
        const result = await c.query(
          `update public.rooms set photo_url = 'https://ejemplo.test/x.jpg' where hotel_id = $1 and code = '101'`,
          [hotelA],
        );
        return result.rowCount ?? 0;
      });
      expect(affected).toBe(0);
    }
  });
});
