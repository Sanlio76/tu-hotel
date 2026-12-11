import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;

const ADMIN_A = "56565656-5656-4565-8565-565656565656";
const RECEP_A = "78787878-7878-4787-8787-787878787878";
const ADMIN_B = "90909090-9090-4909-8909-909090909090";
const CAFE_A = "12121212-3434-4121-8121-121212121212";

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
  await createUser(ADMIN_A, "poscat-admin-a@demo.local");
  await createUser(RECEP_A, "poscat-recep-a@demo.local");
  await createUser(ADMIN_B, "poscat-admin-b@demo.local");
  await createUser(CAFE_A, "poscat-cafe-a@demo.local");
  hotelA = await createHotel(client, "poscat-hotel-a", "Hotel Categorías A");
  hotelB = await createHotel(client, "poscat-hotel-b", "Hotel Categorías B");
  await addMember(client, hotelA, ADMIN_A, "hotel_admin");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelA, CAFE_A, "cafeteria");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.pos_products where hotel_id = $1", [hotelA]);
  await client.query("delete from public.pos_categories where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  const ids = [ADMIN_A, RECEP_A, ADMIN_B, CAFE_A];
  await client.query("delete from public.profiles where id = any($1::uuid[])", [ids]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [ids]);
  await client.end();
});

describe("pos_categories (0065)", () => {
  it("pos.manage crea una categoría y la lee; recepción no puede crearla", async () => {
    await asUserCommitting(ADMIN_A, (c) =>
      c.query(
        "insert into public.pos_categories (hotel_id, name, sort_order) values ($1, 'Café', 1)",
        [hotelA],
      ),
    );

    const code = await expectSqlError(() =>
      asUserCommitting(RECEP_A, (c) =>
        c.query(
          "insert into public.pos_categories (hotel_id, name) values ($1, 'Panadería')",
          [hotelA],
        ),
      ),
    );
    expect(code).toBe("42501");
  });

  it("el otro hotel no ve las categorías de este (aislamiento)", async () => {
    const { asUser } = await import("./helpers");
    const count = await asUser(ADMIN_B, async (c) => {
      const r = await c.query<{ count: string }>(
        "select count(*)::text as count from public.pos_categories where hotel_id = $1",
        [hotelA],
      );
      return Number(r.rows[0].count);
    });
    expect(count).toBe(0);
  });

  it("nombre duplicado en el mismo hotel se rechaza", async () => {    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN_A, (c) =>
        c.query(
          "insert into public.pos_categories (hotel_id, name) values ($1, 'Café')",
          [hotelA],
        ),
      ),
    );
    expect(code).toBe("23505");
  });

  it("Cafetería (solo vende) ve el catálogo pero no puede crear productos ni categorías", async () => {
    await client.query(
      `insert into public.pos_products (hotel_id, category, name, price_cents)
       values ($1, 'Café', 'Café de prueba', 1000)`,
      [hotelA],
    );

    // Puede ver (pos.view del rol).
    const { asUser } = await import("./helpers");
    const visible = await asUser(CAFE_A, async (c) => {
      const cats = await c.query<{ count: string }>(
        "select count(*)::text as count from public.pos_categories where hotel_id = $1",
        [hotelA],
      );
      const prods = await c.query<{ count: string }>(
        "select count(*)::text as count from public.pos_products where hotel_id = $1",
        [hotelA],
      );
      return [Number(cats.rows[0].count), Number(prods.rows[0].count)];
    });
    expect(visible[0]).toBeGreaterThanOrEqual(1);
    expect(visible[1]).toBeGreaterThanOrEqual(1);

    // No puede administrar: sin pos.manage, RLS rechaza las escrituras.
    const insertProduct = await expectSqlError(() =>
      asUserCommitting(CAFE_A, (c) =>
        c.query(
          "insert into public.pos_products (hotel_id, category, name, price_cents) values ($1, 'Café', 'No debería', 1000)",
          [hotelA],
        ),
      ),
    );
    expect(insertProduct).toBe("42501");

    const insertCategory = await expectSqlError(() =>
      asUserCommitting(CAFE_A, (c) =>
        c.query(
          "insert into public.pos_categories (hotel_id, name) values ($1, 'Nueva')",
          [hotelA],
        ),
      ),
    );
    expect(insertCategory).toBe("42501");
  });
});
