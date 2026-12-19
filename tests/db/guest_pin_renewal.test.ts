import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asAnonCommitting, asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let bookingA: string;
let tokenA: string;
let bookingB: string;
let tokenB: string;
let confirmedBooking: string;
let confirmedToken: string;
const bookingIds: string[] = [];

const ADMIN_A = "cdcdcdcd-cdcd-4dcd-8dcd-911200000001";
const RECEP_A = "cdcdcdcd-cdcd-4dcd-8dcd-911200000002";
const ADMIN_B = "cdcdcdcd-cdcd-4dcd-8dcd-911200000003";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(`insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`, [id]);
}

async function seedBooking(hotel: string, code: string, status = "checked_in"): Promise<{ id: string; token: string }> {
  const guest = await client.query<{ id: string }>(
    `insert into public.guests (hotel_id, full_name) values ($1, 'QA Renovación') returning id`,
    [hotel],
  );
  const b = await client.query<{ id: string; checkin_token: string }>(
    `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
     values ($1, $2, $3, current_date - 1, current_date + 2, $4, 100000) returning id, checkin_token`,
    [hotel, code, guest.rows[0].id, status],
  );
  await client.query(`update public.bookings set charge_pin_hash = 'seedhash' where id = $1`, [b.rows[0].id]);
  bookingIds.push(b.rows[0].id);
  return { id: b.rows[0].id, token: b.rows[0].checkin_token };
}

async function pinState(id: string) {
  const { rows } = await client.query<{ n: number; last: string | null; pending: string | null }>(
    `select guest_pin_renewals_count as n, guest_pin_last_renewed_at as last, charge_pin_pending as pending
       from public.bookings where id = $1`,
    [id],
  );
  return rows[0];
}

function renew(token: string) {
  return asAnonCommitting((c) => c.query("select public.guest_renew_charge_pin($1::uuid) as pin", [token]));
}

async function renewError(token: string): Promise<string> {
  try {
    await renew(token);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("Se esperaba un error al renovar y no ocurrió.");
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN_A, "gpr-admin-a@demo.local");
  await createUser(RECEP_A, "gpr-recep-a@demo.local");
  await createUser(ADMIN_B, "gpr-admin-b@demo.local");
  hotelA = await createHotel(client, "gpr-a", "Hotel Renovación A");
  hotelB = await createHotel(client, "gpr-b", "Hotel Renovación B");
  await addMember(client, hotelA, ADMIN_A, "hotel_admin");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");
  const a = await seedBooking(hotelA, "GPR-A1");
  bookingA = a.id;
  tokenA = a.token;
  const b = await seedBooking(hotelB, "GPR-B1");
  bookingB = b.id;
  tokenB = b.token;
  const conf = await seedBooking(hotelA, "GPR-CONF", "confirmed");
  confirmedBooking = conf.id;
  confirmedToken = conf.token;
});

afterAll(async () => {
  if (!client) return;
  await client.query(`delete from public.bookings where id = any($1::uuid[])`, [bookingIds]);
  await client.query(`delete from public.memberships where hotel_id = any($1::uuid[])`, [[hotelA, hotelB]]);
  await client.query(`delete from public.roles where hotel_id = any($1::uuid[])`, [[hotelA, hotelB]]);
  await client.end();
});

describe("renovación del PIN por el huésped (0148, M15)", () => {
  it("sin clave en settings el interruptor está encendido: renueva, cuenta y audita sin PIN", async () => {
    const { rows } = await renew(tokenA);
    const pin = rows[0].pin as string;
    expect(pin).toMatch(/^\d{6}$/);
    const st = await pinState(bookingA);
    expect(st.n).toBe(1);
    expect(st.last).not.toBeNull();
    const { rows: audit } = await client.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_log
        where action = 'guest_renew_charge_pin' and entity_id = $1
        order by created_at desc limit 1`,
      [bookingA],
    );
    expect(audit[0].detail).toMatchObject({ delivery: "guest_renewal", renewal_number: 1 });
    expect(JSON.stringify(audit[0].detail)).not.toContain(pin);
  });

  it("el cooldown de 60 segundos sigue vigente y la segunda renovación suma", async () => {
    expect(await renewError(tokenA)).toContain("Esperá un minuto para renovar de nuevo");
    await client.query(
      `update public.bookings set guest_pin_last_renewed_at = now() - interval '61 seconds' where id = $1`,
      [bookingA],
    );
    await renew(tokenA);
    expect((await pinState(bookingA)).n).toBe(2);
  });

  it("el trigger rechaza el UPDATE directo de las columnas nuevas, pero no el de otras", async () => {
    // En Supabase `authenticated` tiene UPDATE de tabla sobre bookings por
    // privilegios por defecto (no declarados en migraciones): se recrea acá
    // junto con una policy UPDATE temporaria para poder probar el trigger.
    await client.query(`grant update on public.bookings to authenticated`);
    await client.query(`drop policy if exists bookings_update_test_tmp on public.bookings`);
    await client.query(
      `create policy bookings_update_test_tmp on public.bookings for update to authenticated
         using (public.is_hotel_member(hotel_id)) with check (public.is_hotel_member(hotel_id))`,
    );
    try {
      const msgDe = async (fn: () => Promise<unknown>): Promise<string> => {
        try {
          await fn();
        } catch (e) {
          return (e as Error).message;
        }
        throw new Error("Se esperaba un error y no ocurrió.");
      };
      expect(
        await msgDe(() =>
          asUser(ADMIN_A, (c) =>
            c.query(`update public.bookings set guest_pin_renewals_count = 9 where id = $1`, [bookingA]),
          ),
        ),
      ).toContain("solo se cambian renovando desde Mi Estadía");
      expect(
        await msgDe(() =>
          asUser(ADMIN_A, (c) =>
            c.query(`update public.bookings set guest_pin_last_renewed_at = now() where id = $1`, [bookingA]),
          ),
        ),
      ).toContain("solo se cambian renovando desde Mi Estadía");
      const codeAnon = await expectSqlError(() =>
        asAnon((c) =>
          c.query(`update public.bookings set guest_pin_renewals_count = 9 where id = $1`, [bookingA]),
        ),
      );
      expect(codeAnon).toBe("42501");

      // Otras columnas de bookings sí se pueden actualizar directo.
      const upd = await asUser(ADMIN_A, (c) =>
        c.query(`update public.bookings set total_cents = total_cents + 1 where id = $1`, [bookingA]),
      );
      expect(upd.rowCount).toBe(1);

      const { rows } = await asUser(ADMIN_A, (c) =>
        c.query(`select guest_pin_renewals_count as n from public.bookings where id = $1`, [bookingA]),
      );
      expect(rows[0].n).toBe(2);
    } finally {
      await client.query(`drop policy if exists bookings_update_test_tmp on public.bookings`);
    }
  });

  it("tope de 5: la quinta pasa y la sexta devuelve el límite amable", async () => {
    await client.query(
      `update public.bookings set guest_pin_renewals_count = 4, guest_pin_last_renewed_at = now() - interval '61 seconds' where id = $1`,
      [bookingA],
    );
    await renew(tokenA);
    expect((await pinState(bookingA)).n).toBe(5);
    expect(await renewError(tokenA)).toBe(
      "Llegaste al límite de renovaciones. Pedí un código nuevo en recepción.",
    );
    expect((await pinState(bookingA)).n).toBe(5);
  });

  it("la reemisión de recepción reinicia contador y hora", async () => {
    await asUserCommitting(RECEP_A, (c) =>
      c.query("select public.reissue_charge_pin($1::uuid, 'Perdió la tarjeta (QA)')", [bookingA]),
    );
    const st = await pinState(bookingA);
    expect(st.n).toBe(0);
    expect(st.last).toBeNull();
    expect(st.pending).not.toBeNull();
    await renew(tokenA);
    expect((await pinState(bookingA)).n).toBe(1);
  });

  it("el interruptor fusiona la clave sin pisar el resto de settings (y exige settings.manage)", async () => {
    await client.query(
      `update public.hotels set settings = '{"pos_charge_requires_pin":true,"nested":{"x":1}}'::jsonb where id = $1`,
      [hotelA],
    );
    const code = await expectSqlError(() =>
      asUserCommitting(RECEP_A, (c) =>
        c.query("select public.set_hotel_guest_pin_renewal_config($1::uuid, false)", [hotelA]),
      ),
    );
    expect(code).toBe("42501");

    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.set_hotel_guest_pin_renewal_config($1::uuid, false)", [hotelA]),
    );
    const { rows } = await client.query<{ settings: Record<string, unknown> }>(
      `select settings from public.hotels where id = $1`,
      [hotelA],
    );
    expect(rows[0].settings).toMatchObject({
      pos_charge_requires_pin: true,
      guest_pin_renewal_enabled: false,
    });
    expect(rows[0].settings.nested).toEqual({ x: 1 });

    await client.query(
      `update public.bookings set guest_pin_last_renewed_at = now() - interval '61 seconds' where id = $1`,
      [bookingA],
    );
    expect(await renewError(tokenA)).toContain("no permite renovar el código");
  });

  it("cast seguro: clave ausente o vacía = encendido por defecto", async () => {
    // Sin la clave (settings no admite null en el modelo: default '{}').
    await client.query(`update public.hotels set settings = '{}'::jsonb where id = $1`, [hotelA]);
    await client.query(
      `update public.bookings set guest_pin_last_renewed_at = now() - interval '61 seconds' where id = $1`,
      [bookingA],
    );
    await renew(tokenA);
    // clave en string vacío (como puede dejar un guardado parcial).
    await client.query(
      `update public.hotels set settings = '{"guest_pin_renewal_enabled":""}'::jsonb where id = $1`,
      [hotelA],
    );
    await client.query(
      `update public.bookings set guest_pin_last_renewed_at = now() - interval '61 seconds' where id = $1`,
      [bookingA],
    );
    await renew(tokenA);
    expect((await pinState(bookingA)).n).toBe(3);
  });

  it("aislamiento: el interruptor y el contador son por hotel; solo checked_in renueva", async () => {
    // A quedó encendido por el caso anterior; lo apago para el cruce.
    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.set_hotel_guest_pin_renewal_config($1::uuid, false)", [hotelA]),
    );
    await renew(tokenB);
    expect((await pinState(bookingB)).n).toBe(1);
    await client.query(
      `update public.bookings set guest_pin_last_renewed_at = now() - interval '61 seconds' where id = $1`,
      [bookingA],
    );
    expect(await renewError(tokenA)).toContain("no permite renovar el código");
    expect(await renewError(confirmedToken)).toContain("Reserva no encontrada");
    expect(confirmedBooking).toBeTruthy();
  });
});
