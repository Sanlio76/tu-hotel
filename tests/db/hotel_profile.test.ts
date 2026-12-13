import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;

const PLATFORM = "aaaaaaaa-aaaa-4aaa-8aaa-910600000001";
const HOTEL_ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-910600000002";

async function createUser(id: string, email: string, platformAdmin: boolean) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [
    id,
    email,
  ]);
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', $2)
     on conflict (id) do update set is_platform_admin = excluded.is_platform_admin`,
    [id, platformAdmin],
  );
}

const PROFILE_SQL = `select public.platform_set_hotel_profile(
  p_hotel_id := $1::uuid, p_city := $2, p_address := $3,
  p_latitude := $4::double precision, p_longitude := $5::double precision,
  p_email := $6, p_phone := $7, p_whatsapp := $8, p_require_onboarding := $9::boolean
)`;

beforeAll(async () => {
  client = await superuserClient();
  await createUser(PLATFORM, "profile-platform@demo.local", true);
  await createUser(HOTEL_ADMIN, "profile-hotel@demo.local", false);
  hotelId = await createHotel(client, "profile-hotel", "Hotel Perfil");
  await addMember(client, hotelId, HOTEL_ADMIN, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [[PLATFORM, HOTEL_ADMIN]]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [[PLATFORM, HOTEL_ADMIN]]);
  await client.end();
});

describe("perfil del hotel desde el admin global (0106)", () => {
  it("guarda ciudad normalizada, dirección, coordenadas, contacto y la marca de primer ingreso", async () => {
    await asUser(PLATFORM, async (c) => {
      await c.query(PROFILE_SQL, [
        hotelId, "Chascomús", "Av. Costanera 123", -35.575, -58.432,
        "Reservas@Hotel.test", "+54 2241 000000", "", true,
      ]);
      const { rows } = await c.query(
        "select city, address, latitude, longitude, contact, settings from public.hotels where id = $1",
        [hotelId],
      );
      expect(rows[0].city).toBe("chascomus");
      expect(rows[0].address).toBe("Av. Costanera 123");
      expect(rows[0].latitude).toBeCloseTo(-35.575);
      expect(rows[0].longitude).toBeCloseTo(-58.432);
      expect(rows[0].contact).toEqual({ email: "reservas@hotel.test", phone: "+54 2241 000000", whatsapp: null });
      expect(rows[0].settings.onboarding).toEqual({ required: true });
    });
  });

  it("sin pedir el primer ingreso no toca settings (hoteles existentes)", async () => {
    await asUser(PLATFORM, async (c) => {
      await c.query("update public.hotels set settings = '{\"deposit_percent\": 30}' where id = $1", [hotelId]);
      await c.query(PROFILE_SQL, [hotelId, null, null, null, null, "a@hotel.test", null, null, false]);
      const { rows } = await c.query("select settings from public.hotels where id = $1", [hotelId]);
      expect(rows[0].settings).toEqual({ deposit_percent: 30 });
    });
  });

  it("solo el admin global puede usarla", async () => {
    const code = await expectSqlError(() =>
      asUser(HOTEL_ADMIN, (c) =>
        c.query(PROFILE_SQL, [hotelId, "Otra", "Calle 1", null, null, "x@hotel.test", null, null, true]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("valida coordenadas y email", async () => {
    const soloLatitud = await expectSqlError(() =>
      asUser(PLATFORM, (c) => c.query(PROFILE_SQL, [hotelId, null, null, -35, null, null, null, null, false])),
    );
    expect(soloLatitud).toBe("23514");
    const fueraDeRango = await expectSqlError(() =>
      asUser(PLATFORM, (c) => c.query(PROFILE_SQL, [hotelId, null, null, -95, 10, null, null, null, false])),
    );
    expect(fueraDeRango).toBe("23514");
    const email = await expectSqlError(() =>
      asUser(PLATFORM, (c) => c.query(PROFILE_SQL, [hotelId, null, null, null, null, "no-es-email", null, null, false])),
    );
    expect(email).toBe("23514");
  });
});
