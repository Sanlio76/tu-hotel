import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";

export type Fixture = {
  hotelA: string;
  hotelB: string;
  hotelSuspended: string;
  userAdminA: string;
  userReceptionA: string;
  userAdminB: string;
  userSuspended: string;
  userNoMembership: string;
  platformAdmin: string;
  roleAdminA: string;
};

const USERS = {
  userAdminA: "11111111-1111-4111-8111-111111111111",
  userReceptionA: "22222222-2222-4222-8222-222222222222",
  userAdminB: "33333333-3333-4333-8333-333333333333",
  userSuspended: "44444444-4444-4444-8444-444444444444",
  userNoMembership: "55555555-5555-4555-8555-555555555555",
  platformAdmin: "99999999-9999-4999-8999-999999999999",
};

export async function createHotel(
  client: Client,
  slug: string,
  name: string,
  status = "active",
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.hotels (slug, name, status) values ($1, $2, $3) returning id`,
    [slug, name, status],
  );
  const hotelId = rows[0].id;

  await client.query(
    `insert into public.roles (hotel_id, code, name, is_system)
     select $1, code, name, true from public.roles where hotel_id is null`,
    [hotelId],
  );

  await client.query(
    `insert into public.role_permissions (role_id, permission_id)
     select hr.id, rp.permission_id
     from public.roles hr
     join public.roles t on t.hotel_id is null and t.code = hr.code
     join public.role_permissions rp on rp.role_id = t.id
     where hr.hotel_id = $1`,
    [hotelId],
  );

  return hotelId;
}

export async function addMember(
  client: Client,
  hotelId: string,
  userId: string,
  roleCode: string,
) {
  await client.query(
    `insert into public.memberships (hotel_id, user_id, role_id)
     select $1, $2, r.id from public.roles r where r.hotel_id = $1 and r.code = $3`,
    [hotelId, userId, roleCode],
  );
}

export async function buildFixture(): Promise<Fixture> {
  const client = await superuserClient();

  try {
    for (const [key, id] of Object.entries(USERS)) {
      await client.query(
        `insert into auth.users (id, email) values ($1, $2)
         on conflict (id) do nothing`,
        [id, `${key.toLowerCase()}@demo.local`],
      );
      await client.query(
        `insert into public.profiles (id, full_name, is_platform_admin)
         values ($1, $2, $3)
         on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
        [
          id,
          `Usuario ${key}`,
          key === "platformAdmin",
        ],
      );
    }

    const hotelA = await createHotel(client, "demo-giraldilla", "Hotel Demo Giraldilla");
    const hotelB = await createHotel(client, "demo-otro", "Hotel Demo Otro");
    const hotelSuspended = await createHotel(
      client,
      "demo-suspendido",
      "Hotel Demo Suspendido",
      "suspended",
    );

    await addMember(client, hotelA, USERS.userAdminA, "hotel_admin");
    await addMember(client, hotelA, USERS.userReceptionA, "reception");
    await addMember(client, hotelB, USERS.userAdminB, "hotel_admin");
    await addMember(client, hotelSuspended, USERS.userSuspended, "hotel_admin");

    const { rows } = await client.query<{ id: string }>(
      `select id from public.roles where hotel_id = $1 and code = 'hotel_admin'`,
      [hotelA],
    );

    // Inventario ficticio de cada hotel para probar el aislamiento de negocio.
    for (const [hotelId, roomRef] of [
      [hotelA, "A-101"],
      [hotelB, "B-201"],
    ] as const) {
      await client.query(
        `insert into public.booking_room_holds (hotel_id, room_ref, stay, status)
         values ($1, $2, daterange('2026-12-01', '2026-12-05', '[)'), 'confirmed')`,
        [hotelId, roomRef],
      );
    }

    return {
      hotelA,
      hotelB,
      hotelSuspended,
      userAdminA: USERS.userAdminA,
      userReceptionA: USERS.userReceptionA,
      userAdminB: USERS.userAdminB,
      userSuspended: USERS.userSuspended,
      userNoMembership: USERS.userNoMembership,
      platformAdmin: USERS.platformAdmin,
      roleAdminA: rows[0].id,
    };
  } finally {
    await client.end();
  }
}

export async function cleanupFixture(fixture: Fixture) {
  const client = await superuserClient();
  try {
    await client.query(
      `delete from public.booking_room_holds where hotel_id = any($1::uuid[])`,
      [[fixture.hotelA, fixture.hotelB, fixture.hotelSuspended]],
    );
    await client.query(
      `delete from public.memberships where hotel_id = any($1::uuid[])`,
      [[fixture.hotelA, fixture.hotelB, fixture.hotelSuspended]],
    );
    await client.query(
      `delete from public.roles where hotel_id = any($1::uuid[])`,
      [[fixture.hotelA, fixture.hotelB, fixture.hotelSuspended]],
    );
    // Los hoteles no se borran: audit_log los referencia con ON DELETE RESTRICT
    // y la auditoría es inmutable por diseño. La base de pruebas es efímera.
  } finally {
    await client.end();
  }
}

export { asUser, expectSqlError, superuserClient };
