import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asAnon, asAnonCommitting, asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotel: string;
let bookingId: string;
let token: string;
let pointId: string;
let productId: string;

const ADMIN = "abababab-abab-4bab-8bab-911100000001";
const RECEP = "abababab-abab-4bab-8bab-911100000002";

async function createUser(id: string, email: string) {
  await client.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`, [id, email]);
  await client.query(`insert into public.profiles (id, full_name) values ($1, 'Usuario') on conflict (id) do nothing`, [
    id,
  ]);
}

function sale(userId: string, surname: string, requestedBy: string | null = "titular", channel: string | null = "mostrador") {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ id: string }>(
      `select public.create_pos_sale($1::uuid, $2::uuid, $3::jsonb, 'charge', null, $4::uuid, $5, false, null, $6, $7, 'pidió por teléfono') as id`,
      [hotel, pointId, JSON.stringify([{ product_id: productId, quantity: 1 }]), bookingId, surname, requestedBy, channel],
    );
    return r.rows[0].id;
  });
}

function manualCharge(userId: string, cents: number) {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ id: string }>(
      `select public.add_booking_charge($1::uuid, 'Lavandería', $2, false, null, 'acompanante', 'telefono_habitacion') as id`,
      [bookingId, cents],
    );
    return r.rows[0].id;
  });
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN, "rc-admin@demo.local");
  await createUser(RECEP, "rc-recep@demo.local");
  hotel = await createHotel(client, "rc-a", "Hotel Cargos");
  await addMember(client, hotel, ADMIN, "hotel_admin");
  await addMember(client, hotel, RECEP, "reception");
  const guest = await client.query<{ id: string }>(
    `insert into public.guests (hotel_id, full_name) values ($1, 'Ana María de la Fuente-Ríos') returning id`,
    [hotel],
  );
  const b = await client.query<{ id: string; checkin_token: string }>(
    `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
     values ($1, 'RC-1', $2, current_date - 1, current_date + 2, 'checked_in', 100000) returning id, checkin_token`,
    [hotel, guest.rows[0].id],
  );
  bookingId = b.rows[0].id;
  token = b.rows[0].checkin_token;
  pointId = (
    await client.query<{ id: string }>(`insert into public.pos_points (hotel_id, name) values ($1, 'Bar') returning id`, [
      hotel,
    ])
  ).rows[0].id;
  productId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents)
       values ($1, $2, 'Bebidas', 'Agua', 50000) returning id`,
      [hotel, pointId],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  // booking_charges y pos_sales se anulan, no se borran; la DB de pruebas es efímera.
  await client.query("delete from public.memberships where hotel_id = $1", [hotel]);
  await client.end();
});

describe("cargos a la habitación, primera etapa (0111, D-189)", () => {
  it("vale cualquier apellido del titular, sin acentos ni mayúsculas; no el nombre de pila", async () => {
    const ok = async (input: string) =>
      (await client.query("select public.surname_matches('Ana María de la Fuente-Ríos', $1) as m", [input])).rows[0].m;
    for (const input of ["rios", "RÍOS", "fuente", "de la fuente", "Fuente Ríos", "maria"]) {
      expect(await ok(input)).toBe(true);
    }
    for (const input of ["ana", "", "gomez", "la fuente rios x"]) {
      expect(await ok(input)).toBe(false);
    }
    expect((await client.query("select public.surname_matches('Cher', 'cher') as m")).rows[0].m).toBe(true);
    expect(await sale(RECEP, "Rios")).toBeTruthy();
    expect(await expectSqlError(() => sale(RECEP, "Ana"))).toBe("23514");
  });

  it("al cargar es obligatorio quién pidió y por qué canal, y queda guardado", async () => {
    expect(await expectSqlError(() => sale(RECEP, "Rios", null, "mostrador"))).toBe("23514");
    expect(await expectSqlError(() => sale(RECEP, "Rios", "titular", "paloma"))).toBe("23514");
    const saleId = await sale(RECEP, "Fuente", "menor", "whatsapp");
    const { rows } = await client.query(
      `select s.requested_by, s.request_channel, s.request_note, c.requested_by as c_by, c.request_channel as c_ch
         from public.pos_sales s join public.booking_charges c on c.pos_sale_id = s.id where s.id = $1`,
      [saleId],
    );
    expect(rows[0]).toEqual({
      requested_by: "menor",
      request_channel: "whatsapp",
      request_note: "pidió por teléfono",
      c_by: "menor",
      c_ch: "whatsapp",
    });
  });

  it("anular lo cargado por uno mismo exige encargado", async () => {
    const own = await manualCharge(RECEP, 1000);
    // El encargado (Administrador) puede anular lo suyo.
    const adminOwn = await manualCharge(ADMIN, 1000);
    await asUserCommitting(ADMIN, (c) => c.query("select public.void_booking_charge($1, 'Error de carga')", [adminOwn]));
    // Un usuario con charges.void pero sin charges.authorize no puede anular lo propio.
    await client.query(
      `insert into public.roles (hotel_id, code, name) values ($1, 'caja_rc', 'Caja') on conflict do nothing`,
      [hotel],
    );
    await client.query(
      `insert into public.role_permissions (role_id, permission_id)
       select r.id, p.id from public.roles r, public.permissions p
        where r.hotel_id = $1 and r.code = 'caja_rc'
          and (p.module, p.action) in (('charges','add'),('charges','void'),('pos','sell'),('pos','void'))
       on conflict do nothing`,
      [hotel],
    );
    const CAJA = "abababab-abab-4bab-8bab-911100000003";
    await createUser(CAJA, "rc-caja@demo.local");
    await addMember(client, hotel, CAJA, "caja_rc");
    const cajaCharge = await manualCharge(CAJA, 1000);
    expect(
      await expectSqlError(() =>
        asUser(CAJA, (c) => c.query("select public.void_booking_charge($1, 'Me equivoqué')", [cajaCharge])),
      ),
    ).toBe("42501");
    // Lo de otro, sin umbral, sí.
    await asUserCommitting(CAJA, (c) => c.query("select public.void_booking_charge($1, 'Pedido duplicado')", [own]));
    // El encargado anula lo de la caja.
    await asUserCommitting(ADMIN, (c) => c.query("select public.void_booking_charge($1, 'Me equivoqué')", [cajaCharge]));

    // Umbral del hotel: monto alto de otro también exige encargado (también al anular la venta POS).
    expect(
      await expectSqlError(() =>
        asUser(CAJA, (c) => c.query("select public.set_hotel_charge_void_threshold($1, 20000)", [hotel])),
      ),
    ).toBe("42501");
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_hotel_charge_void_threshold($1, 20000)", [hotel]));
    const bigSale = await sale(RECEP, "Rios");
    expect(
      await expectSqlError(() =>
        asUser(CAJA, (c) => c.query("select public.void_pos_sale($1, 'No lo pidió')", [bigSale])),
      ),
    ).toBe("42501");
    const small = await manualCharge(RECEP, 1000);
    await asUserCommitting(CAJA, (c) => c.query("select public.void_booking_charge($1, 'Chico')", [small]));
    await asUserCommitting(ADMIN, (c) => c.query("select public.set_hotel_charge_void_threshold($1, null)", [hotel]));
    await asUserCommitting(CAJA, (c) => c.query("select public.void_pos_sale($1, 'No lo pidió')", [bigSale]));
  });

  it("reemitir el PIN pide motivo, no lo devuelve y el huésped lo ve una sola vez", async () => {
    // Con un código ya emitido, issue_charge_pin no reemite (la primera emisión sigue en el check-in).
    await client.query("update public.bookings set charge_pin_hash = repeat('a', 64) where id = $1", [bookingId]);
    expect(
      await expectSqlError(() => asUser(RECEP, (c) => c.query("select public.issue_charge_pin($1)", [bookingId]))),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select public.reissue_charge_pin($1, ' ')", [bookingId])),
      ),
    ).toBe("23514");

    const returned = await asUserCommitting(RECEP, async (c) =>
      (await c.query("select public.reissue_charge_pin($1, 'Llamó el titular, perdió la tarjeta') as r", [bookingId]))
        .rows[0].r,
    );
    expect(returned).toBeFalsy(); // void: el PIN no vuelve al empleado
    expect(
      await expectSqlError(() =>
        asUser(RECEP, (c) => c.query("select charge_pin_pending from public.bookings where id = $1", [bookingId])),
      ),
    ).toBe("42501");

    const pending = await asAnon(async (c) => (await c.query("select public.stay_pin_pending($1) as p", [token])).rows[0].p);
    expect(pending).toBe(true);
    const pin = await asAnonCommitting(async (c) => (await c.query("select public.reveal_stay_pin($1) as p", [token])).rows[0].p);
    expect(pin).toMatch(/^\d{6}$/);
    const again = await asAnonCommitting(async (c) => (await c.query("select public.reveal_stay_pin($1) as p", [token])).rows[0].p);
    expect(again).toBeNull();

    const { rows } = await client.query(
      `select detail from public.audit_log where entity_id = $1 and action = 'issue_charge_pin' order by created_at desc limit 1`,
      [bookingId],
    );
    expect(rows[0].detail).toMatchObject({ reissued: true, reason: "Llamó el titular, perdió la tarjeta" });
    expect(JSON.stringify(rows[0].detail)).not.toContain(pin);
  });
});
