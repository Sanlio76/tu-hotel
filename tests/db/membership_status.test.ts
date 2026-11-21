import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;

const USER_ADMIN = "11111111-6666-4666-8666-111111111111";
const USER_RECEPTION = "22222222-6666-4666-8666-222222222222";

beforeAll(async () => {
  client = await superuserClient();

  for (const [id, email] of [
    [USER_ADMIN, "staffadmin@demo.local"],
    [USER_RECEPTION, "staffrec@demo.local"],
  ] as const) {
    await client.query(
      `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
      [id, email],
    );
    await client.query(
      `insert into public.profiles (id, full_name, is_platform_admin) values ($1, 'Usuario Staff', false) on conflict (id) do nothing`,
      [id],
    );
  }

  hotel = await createHotel(client, "staff-status-h", "Hotel Staff");
  await addMember(client, hotel, USER_ADMIN, "hotel_admin");
  await addMember(client, hotel, USER_RECEPTION, "reception");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotel]);
  await client.query("delete from public.roles where hotel_id = $1", [hotel]);
  for (const id of [USER_ADMIN, USER_RECEPTION]) {
    await client.query("delete from public.profiles where id = $1", [id]);
    await client.query("delete from auth.users where id = $1", [id]);
  }
  await client.end();
});

async function isMember(userId: string): Promise<boolean> {
  return asUser(userId, async (c) => {
    const r = await c.query<{ ok: boolean }>(
      "select public.is_hotel_member($1::uuid) as ok",
      [hotel],
    );
    return r.rows[0].ok;
  });
}

describe("baja inmediata de membresías", () => {
  it("desactivar una membresía bloquea el acceso de inmediato", async () => {
    await asUserCommitting(USER_ADMIN, (c) =>
      c.query(
        "select public.set_membership_status($1::uuid, $2::uuid, 'disabled')",
        [hotel, USER_RECEPTION],
      ),
    );

    expect(await isMember(USER_RECEPTION)).toBe(false);
  });

  it("reactivar restaura el acceso", async () => {
    await asUserCommitting(USER_ADMIN, (c) =>
      c.query(
        "select public.set_membership_status($1::uuid, $2::uuid, 'active')",
        [hotel, USER_RECEPTION],
      ),
    );

    expect(await isMember(USER_RECEPTION)).toBe(true);
  });

  it("la recepción no puede desactivar membresías", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(USER_RECEPTION, (c) =>
        c.query(
          "select public.set_membership_status($1::uuid, $2::uuid, 'disabled')",
          [hotel, USER_ADMIN],
        ),
      ),
    );
    expect(code).toBe("42501");
  });
});
