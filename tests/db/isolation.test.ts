import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  asUser,
  buildFixture,
  cleanupFixture,
  expectSqlError,
  superuserClient,
  type Fixture,
} from "./fixtures";

let fixture: Fixture;

beforeAll(async () => {
  fixture = await buildFixture();
});

afterAll(async () => {
  if (fixture) await cleanupFixture(fixture);
});

describe("aislamiento multi-hotel", () => {
  it("el usuario del hotel A ve solo su hotel", async () => {
    const rows = await asUser(fixture.userAdminA, async (client) => {
      const result = await client.query<{ slug: string }>(
        "select slug from public.hotels order by slug",
      );
      return result.rows;
    });

    expect(rows.map((row) => row.slug)).toEqual(["demo-giraldilla"]);
  });

  it("el usuario del hotel A no ve las membresías del hotel B", async () => {
    const count = await asUser(fixture.userAdminA, async (client) => {
      const result = await client.query<{ count: string }>(
        "select count(*) from public.memberships where hotel_id = $1",
        [fixture.hotelB],
      );
      return Number(result.rows[0].count);
    });

    expect(count).toBe(0);
  });

  it("el usuario del hotel A no puede leer el inventario del hotel B", async () => {
    const count = await asUser(fixture.userAdminA, async (client) => {
      const result = await client.query<{ count: string }>(
        "select count(*) from public.booking_room_holds where hotel_id = $1",
        [fixture.hotelB],
      );
      return Number(result.rows[0].count);
    });

    expect(count).toBe(0);
  });

  it("el usuario del hotel A no puede crear una membresía en el hotel B", async () => {
    const code = await expectSqlError(() =>
      asUser(fixture.userAdminA, async (client) => {
        await client.query(
          `insert into public.memberships (hotel_id, user_id, role_id)
           values ($1, $2, $3)`,
          [fixture.hotelB, fixture.userNoMembership, fixture.roleAdminA],
        );
      }),
    );

    // 42501: row-level security / permiso insuficiente.
    expect(code).toBe("42501");
  });

  it("el usuario del hotel A no puede modificar el hotel B", async () => {
    const affected = await asUser(fixture.userAdminA, async (client) => {
      const result = await client.query(
        "update public.hotels set name = 'Intrusión' where id = $1",
        [fixture.hotelB],
      );
      return result.rowCount;
    });

    expect(affected).toBe(0);
  });

  it("un usuario sin membresía no ve ningún hotel", async () => {
    const count = await asUser(fixture.userNoMembership, async (client) => {
      const result = await client.query<{ count: string }>(
        "select count(*) from public.hotels",
      );
      return Number(result.rows[0].count);
    });

    expect(count).toBe(0);
  });

  it("un hotel suspendido bloquea el acceso de sus usuarios", async () => {
    const visible = await asUser(fixture.userSuspended, async (client) => {
      const result = await client.query<{ count: string }>(
        "select count(*) from public.hotels",
      );
      return Number(result.rows[0].count);
    });

    expect(visible).toBe(0);
  });

  it("el ADMIN global ve todos los hoteles pero no es miembro de ninguno", async () => {
    const result = await asUser(fixture.platformAdmin, async (client) => {
      const hotels = await client.query<{ count: string }>(
        "select count(*) from public.hotels",
      );
      const member = await client.query<{ allowed: boolean }>(
        "select public.is_hotel_member($1) as allowed",
        [fixture.hotelA],
      );
      return {
        hotels: Number(hotels.rows[0].count),
        member: member.rows[0].allowed,
      };
    });

    expect(result.hotels).toBeGreaterThanOrEqual(3);
    expect(result.member).toBe(false);
  });
});

describe("permisos por módulo y acción", () => {
  it("recepción no puede administrar usuarios", async () => {
    const allowed = await asUser(fixture.userReceptionA, async (client) => {
      const result = await client.query<{ allowed: boolean }>(
        "select public.has_permission($1, 'staff', 'manage') as allowed",
        [fixture.hotelA],
      );
      return result.rows[0].allowed;
    });

    expect(allowed).toBe(false);
  });

  it("recepción puede crear reservas", async () => {
    const allowed = await asUser(fixture.userReceptionA, async (client) => {
      const result = await client.query<{ allowed: boolean }>(
        "select public.has_permission($1, 'bookings', 'create') as allowed",
        [fixture.hotelA],
      );
      return result.rows[0].allowed;
    });

    expect(allowed).toBe(true);
  });

  it("recepción no puede administrar roles", async () => {
    const code = await expectSqlError(() =>
      asUser(fixture.userReceptionA, async (client) => {
        await client.query(
          `insert into public.roles (hotel_id, code, name) values ($1, 'inventado', 'Rol inventado')`,
          [fixture.hotelA],
        );
      }),
    );

    expect(code).toBe("42501");
  });

  it("el administrador del hotel sí puede administrar roles", async () => {
    const allowed = await asUser(fixture.userAdminA, async (client) => {
      const result = await client.query<{ allowed: boolean }>(
        "select public.has_permission($1, 'staff', 'manage') as allowed",
        [fixture.hotelA],
      );
      return result.rows[0].allowed;
    });

    expect(allowed).toBe(true);
  });
});

describe("auditoría", () => {
  it("registra los cambios de membresía", async () => {
    const count = await asUser(fixture.userAdminA, async (client) => {
      const result = await client.query<{ count: string }>(
        `select count(*) from public.audit_log
         where hotel_id = $1 and entity = 'membership'`,
        [fixture.hotelA],
      );
      return Number(result.rows[0].count);
    });

    expect(count).toBeGreaterThan(0);
  });

  it("el usuario no puede borrar la auditoría", async () => {
    const code = await expectSqlError(() =>
      asUser(fixture.userAdminA, async (client) => {
        await client.query("delete from public.audit_log where hotel_id = $1", [
          fixture.hotelA,
        ]);
      }),
    );

    expect(["42501", "23001"]).toContain(code);
  });

  it("ni el propietario de la tabla puede borrar la auditoría", async () => {
    const code = await expectSqlError(async () => {
      const client = await superuserClient();
      try {
        await client.query("delete from public.audit_log");
      } finally {
        await client.end();
      }
    });

    expect(code).toBe("23001");
  });
});
