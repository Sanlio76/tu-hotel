import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;
let multiMembershipId: string;

const ADMIN = "23232323-2323-4232-8232-232323232323";
const MULTI = "45454545-4545-4454-8545-454545454545";
const MANAGER = "56565656-5656-4565-8565-565656565656";
// UUIDs propios de este archivo (no reutilizar los de otros tests: el perfil es
// global por usuario y un is_platform_admin=true filtrado a otro archivo cambia
// sus chequeos de permiso — ver E.190).
const PLATFORM2 = "70000003-0003-4700-8700-000000000003";
const ADMIN2 = "89898989-8989-4898-8989-898989898989";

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

function setRoles(userId: string, membershipId: string, codes: string[]) {
  return asUserCommitting(userId, (c) =>
    c.query("select public.set_membership_roles($1::uuid, $2::text[])", [
      membershipId,
      codes,
    ]),
  );
}

async function hasPerm(userId: string, module: string, action: string): Promise<boolean> {
  return asUser(userId, async (c) => {
    const r = await c.query<{ has_permission: boolean }>(
      "select public.has_permission($1::uuid, $2, $3) as has_permission",
      [hotelId, module, action],
    );
    return r.rows[0].has_permission;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "multi-admin@demo.local");
  await createUser(MULTI, "multi-user@demo.local");
  await createUser(MANAGER, "multi-manager@demo.local");
  hotelId = await createHotel(client, "multi-hotel", "Hotel Multi Rol");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, MULTI, "housekeeping");

  // Rol custom con staff.manage pero SIN ser Administrador del hotel.
  const { rows: roleRows } = await client.query<{ id: string }>(
    `insert into public.roles (hotel_id, code, name, is_system)
     values ($1, 'manager', 'Gerente', false) returning id`,
    [hotelId],
  );
  await client.query(
    `insert into public.role_permissions (role_id, permission_id)
     select $1, id from public.permissions where module = 'staff' and action = 'manage'`,
    [roleRows[0].id],
  );
  await addMember(client, hotelId, MANAGER, "manager");

  const { rows } = await client.query<{ id: string }>(
    "select id from public.memberships where hotel_id = $1 and user_id = $2",
    [hotelId, MULTI],
  );
  multiMembershipId = rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, MULTI, MANAGER, PLATFORM2, ADMIN2],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [ADMIN, MULTI, MANAGER, PLATFORM2, ADMIN2],
  ]);
  await client.end();
});

describe("membresías multi-rol (0066)", () => {
  it("el backfill asigna el rol primario y has_permission lo respeta", async () => {
    expect(await hasPerm(MULTI, "housekeeping", "view")).toBe(true);
    expect(await hasPerm(MULTI, "pos", "sell")).toBe(false);
  });

  it("staff.manage asigna varios roles y los permisos se unen", async () => {
    await setRoles(ADMIN, multiMembershipId, ["housekeeping", "cafeteria"]);

    expect(await hasPerm(MULTI, "housekeeping", "operate")).toBe(true);
    expect(await hasPerm(MULTI, "pos", "sell")).toBe(true);
    expect(await hasPerm(MULTI, "pos", "view")).toBe(true);

    const ctx = await asUser(MULTI, async (c) => {
      const r = await c.query<{ get_session_context: Record<string, unknown> }>(
        "select public.get_session_context() as get_session_context",
      );
      return r.rows[0].get_session_context;
    });
    const hotels = ctx.hotels as Array<{
      roles: Array<{ code: string }>;
      permissions: Array<{ module: string; action: string }>;
    }>;
    expect(hotels[0].roles.map((r) => r.code).sort()).toEqual([
      "cafeteria",
      "housekeeping",
    ]);
    expect(
      hotels[0].permissions.some(
        (p) => p.module === "pos" && p.action === "sell",
      ),
    ).toBe(true);
  });

  it("sacar un rol quita sus permisos pero conserva los demás", async () => {
    await setRoles(ADMIN, multiMembershipId, ["cafeteria"]);

    expect(await hasPerm(MULTI, "pos", "sell")).toBe(true);
    expect(await hasPerm(MULTI, "housekeeping", "view")).toBe(false);
  });

  it("lista vacía y rol desconocido se rechazan", async () => {
    const empty = await expectSqlError(() =>
      setRoles(ADMIN, multiMembershipId, []),
    );
    expect(empty).toBe("23514");

    const unknown = await expectSqlError(() =>
      setRoles(ADMIN, multiMembershipId, ["no-existe"]),
    );
    expect(unknown).toBe("23514");
  });

  it("staff.manage sin ser Administrador no puede asignar ni quitar el rol Administrador (0072)", async () => {
    // El gerente sí tiene staff.manage (puede asignar roles comunes).
    expect(await hasPerm(MANAGER, "staff", "manage")).toBe(true);

    const assignAdmin = await expectSqlError(() =>
      setRoles(MANAGER, multiMembershipId, ["housekeeping", "hotel_admin"]),
    );
    expect(assignAdmin).toBe("42501");

    await setRoles(MANAGER, multiMembershipId, ["housekeeping"]);
    expect(await hasPerm(MULTI, "housekeeping", "view")).toBe(true);

    // Un Administrador del hotel sí puede asignarlo.
    await setRoles(ADMIN, multiMembershipId, ["hotel_admin"]);
    expect(await hasPerm(MULTI, "staff", "manage")).toBe(true);

    // Pero el gerente no puede quitárselo.
    const removeAdmin = await expectSqlError(() =>
      setRoles(MANAGER, multiMembershipId, ["housekeeping"]),
    );
    expect(removeAdmin).toBe("42501");

    // Restaurar como estaba para las demás pruebas.
    await setRoles(ADMIN, multiMembershipId, ["housekeeping"]);
  });

  it("uno no puede cambiar sus propios roles", async () => {
    const code = await expectSqlError(() =>
      setRoles(MULTI, multiMembershipId, ["hotel_admin"]),
    );
    expect(code).toBe("42501");
  });

  it("último Administrador activo: no se puede desactivar ni degradar (0136)", async () => {
    await createUser(PLATFORM2, "multi-platform2@demo.local");
    await createUser(ADMIN2, "multi-admin2@demo.local");
    await client.query("update public.profiles set is_platform_admin = true where id = $1", [
      PLATFORM2,
    ]);
    await addMember(client, hotelId, ADMIN2, "hotel_admin");

    const membershipDe = async (userId: string) => {
      const { rows } = await client.query<{ id: string }>(
        "select id from public.memberships where hotel_id = $1 and user_id = $2",
        [hotelId, userId],
      );
      return rows[0].id;
    };
    const adminId = await membershipDe(ADMIN);
    const admin2Id = await membershipDe(ADMIN2);
    const setStaff = (membershipId: string, status: string | null, role: string | null) =>
      asUserCommitting(PLATFORM2, (c) =>
        c.query("select public.hotel_set_staff_membership($1::uuid, $2::uuid, $3, $4)", [
          hotelId,
          membershipId,
          status,
          role,
        ]),
      );

    // Con dos administradores activos, degradar a uno va bien.
    await setStaff(admin2Id, null, "reception");
    // Y la degradación revoca de verdad: membership_roles ya no tiene hotel_admin
    // para ese usuario (bug corregido en 0136: antes quedaba vigente).
    const { rows: rolesRows } = await client.query<{ count: string }>(
      `select count(*)::text as count
       from public.membership_roles mr
       join public.roles r on r.id = mr.role_id
       where mr.membership_id = $1 and r.code = 'hotel_admin'`,
      [admin2Id],
    );
    expect(rolesRows[0].count).toBe("0");
    // Ahora ADMIN es el último: ni desactivarlo ni quitarle el rol (por
    // ninguna de las dos RPC) puede dejar el hotel sin administrador.
    expect(await expectSqlError(() => setStaff(adminId, "disabled", null))).toBe("22023");
    expect(await expectSqlError(() => setStaff(adminId, null, "reception"))).toBe("22023");
    expect(await expectSqlError(() => setRoles(PLATFORM2, adminId, ["reception"]))).toBe("22023");

    // Al promover a otro, degradar al primero vuelve a ser válido.
    await setRoles(PLATFORM2, multiMembershipId, ["hotel_admin"]);
    await setRoles(PLATFORM2, adminId, ["reception"]);
    const { rows } = await client.query<{ code: string }>(
      `select r.code from public.memberships m
       join public.roles r on r.id = m.role_id
       where m.id = $1`,
      [adminId],
    );
    expect(rows[0].code).toBe("reception");
    // Restaurar para las demás pruebas del archivo.
    await setRoles(PLATFORM2, adminId, ["hotel_admin"]);
    await setRoles(PLATFORM2, multiMembershipId, ["housekeeping"]);
  });
});
