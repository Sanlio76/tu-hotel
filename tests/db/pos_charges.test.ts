import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let pointId: string;
let cafeId: string;
let medialunaId: string;
let inactiveId: string;
let otherPointProductId: string;
let checkedBookingId: string;
let confirmedBookingId: string;
let guestId: string;

const ADMIN_A = "dddddddd-dddd-4ddd-8ddd-999999999999";
const RECEP_A = "eeeeeeee-eeee-4eee-8eee-999999999999";
const CAFE_A = "ffffffff-ffff-4fff-8fff-999999999999";
const ADMIN_B = "abababab-abab-4aba-8aba-999999999999";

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

async function balanceAs(userId: string, bookingId: string): Promise<number> {
  const { asUser } = await import("./helpers");
  return asUser(userId, async (c) => {
    const r = await c.query<{ booking_balance: number }>(
      "select public.booking_balance($1::uuid) as booking_balance",
      [bookingId],
    );
    return Number(r.rows[0].booking_balance);
  });
}

function sale(
  userId: string,
  args: {
    hotelId?: string;
    pointId?: string;
    items: unknown;
    mode: string;
    method?: string | null;
    bookingId?: string | null;
    surname?: string | null;
    adultConfirmed?: boolean;
    chargePin?: string | null;
  },
) {
  return asUserCommitting(userId, async (c) => {
    const r = await c.query<{ create_pos_sale: string }>(
      "select public.create_pos_sale($1::uuid, $2::uuid, $3::jsonb, $4, $5, $6::uuid, $7, $8, $9, $10, $11) as create_pos_sale",
      [
        args.hotelId ?? hotelA,
        args.pointId ?? pointId,
        JSON.stringify(args.items),
        args.mode,
        args.method ?? null,
        args.bookingId ?? null,
        args.surname ?? null,
        args.adultConfirmed ?? false,
        args.chargePin ?? null,
        // Quién pidió y canal (0111): obligatorios al cargar a la habitación.
        args.mode === "charge" ? "titular" : null,
        args.mode === "charge" ? "mostrador" : null,
      ],
    );
    return r.rows[0].create_pos_sale;
  });
}

/** Reemite el PIN (0111: con motivo, sin devolverlo) y lo lee como lo vería el huésped. */
async function freshPin(bookingId: string): Promise<string> {
  await asUserCommitting(RECEP_A, (c) =>
    c.query("select public.reissue_charge_pin($1::uuid, 'Prueba')", [bookingId]),
  );
  const { rows } = await client.query<{ charge_pin_pending: string }>(
    "select charge_pin_pending from public.bookings where id = $1",
    [bookingId],
  );
  return rows[0].charge_pin_pending;
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN_A, "pos-admin-a@demo.local");
  await createUser(RECEP_A, "pos-recep-a@demo.local");
  await createUser(CAFE_A, "pos-cafe-a@demo.local");
  await createUser(ADMIN_B, "pos-admin-b@demo.local");

  hotelA = await createHotel(client, "pos-hotel-a", "Hotel POS A");
  hotelB = await createHotel(client, "pos-hotel-b", "Hotel POS B");
  await addMember(client, hotelA, ADMIN_A, "hotel_admin");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelA, CAFE_A, "cafeteria");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");

  guestId = (
    await client.query<{ id: string }>(
      `insert into public.guests (hotel_id, full_name) values ($1, 'María Gómez') returning id`,
      [hotelA],
    )
  ).rows[0].id;

  checkedBookingId = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       values ($1, 'POS-0001', $2, '2027-05-01', '2027-05-04', 'checked_in', 300000) returning id`,
      [hotelA, guestId],
    )
  ).rows[0].id;
  confirmedBookingId = (
    await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, status, total_cents)
       values ($1, 'POS-0002', $2, '2027-06-01', '2027-06-03', 'confirmed', 200000) returning id`,
      [hotelA, guestId],
    )
  ).rows[0].id;

  pointId = (
    await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Cafetería') returning id`,
      [hotelA],
    )
  ).rows[0].id;
  const otherPointId = (
    await client.query<{ id: string }>(
      `insert into public.pos_points (hotel_id, name) values ($1, 'Bar') returning id`,
      [hotelA],
    )
  ).rows[0].id;

  cafeId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents)
       values ($1, $2, 'Café', 'Cafe con leche', 50000) returning id`,
      [hotelA, pointId],
    )
  ).rows[0].id;
  medialunaId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents)
       values ($1, $2, 'Panadería', 'Medialuna', 30000) returning id`,
      [hotelA, pointId],
    )
  ).rows[0].id;
  inactiveId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents, active)
       values ($1, $2, 'Café', 'Producto inactivo', 10000, false) returning id`,
      [hotelA, pointId],
    )
  ).rows[0].id;
  otherPointProductId = (
    await client.query<{ id: string }>(
      `insert into public.pos_products (hotel_id, point_id, category, name, price_cents)
       values ($1, $2, 'Bar', 'Trago de otro punto', 70000) returning id`,
      [hotelA, otherPointId],
    )
  ).rows[0].id;

  await client.query(
    `insert into public.payments (hotel_id, booking_id, amount_cents, method, type, created_by)
     values ($1, $2, 100000, 'cash', 'deposit', $3)`,
    [hotelA, checkedBookingId, ADMIN_A],
  );
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_charges where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.pos_sale_items where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.pos_sales where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.pos_products where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.pos_points where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  // payments/bookings quedan (inmutables; la base efímera se descarta).
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  const ids = [ADMIN_A, RECEP_A, CAFE_A, ADMIN_B];
  await client.query("delete from public.profiles where id = any($1::uuid[])", [ids]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [ids]);
  await client.end();
});

describe("cuenta del huésped + POS (0060)", () => {
  it("cargo manual suma al saldo y anular con motivo lo saca (con auditoría)", async () => {
    expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);

    const chargeId = await asUserCommitting(RECEP_A, async (c) => {
      const r = await c.query<{ add_booking_charge: string }>(
        "select public.add_booking_charge($1::uuid, 'Lavandería', 25000, p_requested_by => 'titular', p_request_channel => 'mostrador') as add_booking_charge",
        [checkedBookingId],
      );
      return r.rows[0].add_booking_charge;
    });
    expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(225000);

    const noReason = await expectSqlError(() =>
      asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_booking_charge($1::uuid, '')", [chargeId]),
      ),
    );
    expect(noReason).toBe("23514");

    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.void_booking_charge($1::uuid, 'Cargo erróneo')", [chargeId]),
    );
    expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);

    const audit = await client.query<{ count: string }>(
      "select count(*)::text as count from public.audit_log where entity = 'booking_charge' and action = 'void'",
    );
    expect(Number(audit.rows[0].count)).toBeGreaterThanOrEqual(1);
  });

  it("no carga consumos a una reserva que no está checked_in", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(RECEP_A, (c) =>
        c.query("select public.add_booking_charge($1::uuid, 'Lavandería', 1000, p_requested_by => 'titular', p_request_channel => 'mostrador')", [
          confirmedBookingId,
        ]),
      ),
    );
    expect(code).toBe("23514");
  });

  it("venta paid: precios desde la base (ignora el precio del cliente)", async () => {
    const saleId = await sale(CAFE_A, {
      items: [
        { product_id: cafeId, quantity: 1, price_cents: 1 },
        { product_id: medialunaId, quantity: 3, price_cents: 1 },
      ],
      mode: "paid",
      method: "cash",
    });

    const r = await client.query<{
      number: number;
      total_cents: number;
      status: string;
      payment_method: string;
    }>(
      "select number, total_cents, status, payment_method from public.pos_sales where id = $1",
      [saleId],
    );
    // 1×50000 + 3×30000 = 140000 (no los $1 del cliente).
    expect(r.rows[0].total_cents).toBe(140000);
    expect(r.rows[0].status).toBe("paid");
    expect(r.rows[0].number).toBeGreaterThanOrEqual(1);
  });

  it("rechaza productos inactivos o de otro punto de venta", async () => {
    const inactive = await expectSqlError(() =>
      sale(CAFE_A, {
        items: [{ product_id: inactiveId, quantity: 1 }],
        mode: "paid",
        method: "cash",
      }),
    );
    expect(inactive).toBe("23514");

    const otherPoint = await expectSqlError(() =>
      sale(CAFE_A, {
        items: [{ product_id: otherPointProductId, quantity: 1 }],
        mode: "paid",
        method: "cash",
      }),
    );
    expect(otherPoint).toBe("23514");
  });

  it("cargo a habitación: apellido sin acentos/mayúsculas; incorrecto se rechaza", async () => {
    const wrong = await expectSqlError(() =>
      sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Pérez",
      }),
    );
    expect(wrong).toBe("23514");

    const saleId = await sale(RECEP_A, {
      items: [{ product_id: medialunaId, quantity: 2 }],
      mode: "charge",
      bookingId: checkedBookingId,
      surname: "gomez",
    });

    const charge = await client.query<{ amount_cents: number; source: string }>(
      "select amount_cents, source from public.booking_charges where pos_sale_id = $1",
      [saleId],
    );
    expect(charge.rows[0].amount_cents).toBe(60000);
    expect(charge.rows[0].source).toBe("pos");
    expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(260000);

    // Anular la venta saca el consumo del saldo y deja auditoría.
    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.void_pos_sale($1::uuid, 'Error de carga')", [saleId]),
    );
    expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);

    const audit = await client.query<{ count: string }>(
      "select count(*)::text as count from public.audit_log where entity = 'pos_sale' and action = 'void'",
    );
    expect(Number(audit.rows[0].count)).toBeGreaterThanOrEqual(1);
  });

  it("no carga a una reserva confirmed (sin check-in) ni vende quien no tiene pos.sell", async () => {
    const notCheckedIn = await expectSqlError(() =>
      sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: confirmedBookingId,
        surname: "Gómez",
      }),
    );
    expect(notCheckedIn).toBe("23514");

    const otherHotel = await expectSqlError(() =>
      sale(ADMIN_B, {
        hotelId: hotelA,
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "paid",
        method: "cash",
      }),
    );
    expect(otherHotel).toBe("42501");
  });

  it("hotel que exige adulto: sin confirmación no carga (POS ni manual); con confirmación sí (0068)", async () => {
    // Recepción no puede cambiar la política (settings.manage).
    const noPerm = await expectSqlError(() =>
      asUserCommitting(RECEP_A, (c) =>
        c.query("select public.set_hotel_pos_config($1::uuid, true)", [hotelA]),
      ),
    );
    expect(noPerm).toBe("42501");

    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.set_hotel_pos_config($1::uuid, true)", [hotelA]),
    );

    try {
      // POS a habitación sin adulto: rechazado aunque el apellido sea correcto.
      const posNoAdult = await expectSqlError(() =>
        sale(RECEP_A, {
          items: [{ product_id: cafeId, quantity: 1 }],
          mode: "charge",
          bookingId: checkedBookingId,
          surname: "Gómez",
        }),
      );
      expect(posNoAdult).toBe("23514");

      // Cargo manual sin adulto: rechazado.
      const manualNoAdult = await expectSqlError(() =>
        asUserCommitting(RECEP_A, (c) =>
          c.query("select public.add_booking_charge($1::uuid, 'Lavandería', 1000, p_requested_by => 'titular', p_request_channel => 'mostrador')", [
            checkedBookingId,
          ]),
        ),
      );
      expect(manualNoAdult).toBe("23514");

      // Cobro inmediato: no se afecta por la política.
      const paidSale = await sale(CAFE_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "paid",
        method: "cash",
      });
      expect(paidSale).toBeTruthy();

      // POS a habitación con adulto confirmado: pasa (y se anula en el acto).
      const chargedSale = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        adultConfirmed: true,
      });
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(250000);
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_pos_sale($1::uuid, 'Prueba de política')", [chargedSale]),
      );
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);

      // Manual con adulto: pasa (y se anula en el acto).
      const manualId = await asUserCommitting(RECEP_A, async (c) => {
        const r = await c.query<{ add_booking_charge: string }>(
          "select public.add_booking_charge($1::uuid, 'Lavandería', 10000, true, p_requested_by => 'titular', p_request_channel => 'mostrador') as add_booking_charge",
          [checkedBookingId],
        );
        return r.rows[0].add_booking_charge;
      });
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(210000);
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_booking_charge($1::uuid, 'Prueba de política')", [manualId]),
      );
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);
    } finally {
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.set_hotel_pos_config($1::uuid, false)", [hotelA]),
      );
    }
  });

  it("hotel que exige PIN: sin código o erróneo no carga; con el emitido al check-in sí (0070)", async () => {
    // Recepción emite el PIN de la estadía (devuelto una sola vez).
    // Desde 0111 el PIN se reemite con motivo y no vuelve al empleado: se lee el pendiente.
    const pin = await freshPin(checkedBookingId);
    expect(pin).toMatch(/^\d{6}$/);

    // En la base queda solo el hash, nunca el PIN en claro.
    const hashCheck = await client.query<{ charge_pin_hash: string | null }>(
      "select charge_pin_hash from public.bookings where id = $1",
      [checkedBookingId],
    );
    expect(hashCheck.rows[0].charge_pin_hash).toHaveLength(64);
    expect(hashCheck.rows[0].charge_pin_hash).not.toBe(pin);

    // Con bookings.view tampoco se puede leer el hash (0072: SELECT por columnas sin esa columna).
    const hashDenied = await expectSqlError(() =>
      asUser(RECEP_A, (c) =>
        c.query("select charge_pin_hash from public.bookings where id = $1", [
          checkedBookingId,
        ]),
      ),
    );
    expect(hashDenied).toBe("42501");

    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.set_hotel_pos_config($1::uuid, false, true)", [hotelA]),
    );

    try {
      // POS sin PIN y con PIN erróneo: rechazados aunque el apellido sea correcto.
      const noPin = await expectSqlError(() =>
        sale(RECEP_A, {
          items: [{ product_id: cafeId, quantity: 1 }],
          mode: "charge",
          bookingId: checkedBookingId,
          surname: "Gómez",
        }),
      );
      expect(noPin).toBe("23514");

      const wrongPin = pin === "123456" ? "654321" : "123456";
      // PIN incorrecto: devuelve el centinela ...0001 (el intento queda registrado) sin crear venta.
      const badPinResult = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        chargePin: wrongPin,
      });
      expect(badPinResult).toBe("00000000-0000-4000-8000-000000000001");

      // Manual sin PIN: rechazado.
      const manualNoPin = await expectSqlError(() =>
        asUserCommitting(RECEP_A, (c) =>
          c.query("select public.add_booking_charge($1::uuid, 'Lavandería', 1000, p_requested_by => 'titular', p_request_channel => 'mostrador')", [
            checkedBookingId,
          ]),
        ),
      );
      expect(manualNoPin).toBe("23514");

      // Con el PIN correcto: el POS carga (y se anula en el acto).
      const chargedSale = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        chargePin: pin,
      });
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(250000);
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_pos_sale($1::uuid, 'Prueba de PIN')", [chargedSale]),
      );
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);

      // Manual con PIN: pasa (y se anula en el acto).
      const manualId = await asUserCommitting(RECEP_A, async (c) => {
        const r = await c.query<{ add_booking_charge: string }>(
          "select public.add_booking_charge($1::uuid, 'Lavandería', 10000, false, $2, 'titular', 'mostrador') as add_booking_charge",
          [checkedBookingId, pin],
        );
        return r.rows[0].add_booking_charge;
      });
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(210000);
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_booking_charge($1::uuid, 'Prueba de PIN')", [manualId]),
      );
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);
    } finally {
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.set_hotel_pos_config($1::uuid, false, false)", [hotelA]),
      );
    }
  });

  it("PIN: 5 fallos bloquean (audita sin el PIN), reemitir desbloquea y el acierto reinicia (0072)", async () => {
    const WRONG = "00000000-0000-4000-8000-000000000001";
    const LOCKED = "00000000-0000-4000-8000-000000000002";

    async function pinState() {
      const { rows } = await client.query<{
        attempts: number;
        locked_at: string | null;
      }>(
        "select charge_pin_failed_attempts as attempts, charge_pin_locked_at as locked_at from public.bookings where id = $1",
        [checkedBookingId],
      );
      return rows[0];
    }
    async function issuePin(): Promise<string> {
      return freshPin(checkedBookingId);
    }
    async function wrongAttempt() {
      const bad = (await pinState(), null);
      void bad;
      return sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        chargePin: "999999",
      });
    }

    let pinNow = await issuePin();
    if (pinNow === "999999") pinNow = await issuePin();

    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.set_hotel_pos_config($1::uuid, false, true)", [hotelA]),
    );

    try {
      // Dos fallos seguidos suman intentos.
      expect(await wrongAttempt()).toBe(WRONG);
      expect(await wrongAttempt()).toBe(WRONG);
      expect((await pinState()).attempts).toBe(2);

      // Un acierto reinicia el contador (venta anulada en el acto para no mover el saldo).
      const okSale = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        chargePin: pinNow,
      });
      expect((await pinState()).attempts).toBe(0);
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_pos_sale($1::uuid, 'Prueba de bloqueo')", [okSale]),
      );

      // Cinco fallos seguidos bloquean el PIN.
      for (let i = 1; i <= 5; i++) {
        expect(await wrongAttempt()).toBe(WRONG);
        expect((await pinState()).attempts).toBe(i);
      }
      expect((await pinState()).locked_at).not.toBeNull();

      // Quedan registrados en auditoría, sin el PIN.
      const audit = await client.query<{ count: string }>(
        "select count(*)::text as count from public.audit_log where entity = 'booking' and entity_id = $1 and action = 'charge_pin_failed'",
        [checkedBookingId],
      );
      expect(Number(audit.rows[0].count)).toBeGreaterThanOrEqual(7);

      // Bloqueado: ni el PIN correcto carga.
      const lockedResult = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        chargePin: pinNow,
      });
      expect(lockedResult).toBe(LOCKED);

      // Reemitir desbloquea e invalida el anterior.
      const newPin = await issuePin();
      expect((await pinState()).attempts).toBe(0);
      expect((await pinState()).locked_at).toBeNull();
      const oldPinResult = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        chargePin: pinNow,
      });
      expect(oldPinResult).toBe(WRONG);

      const finalSale = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
        chargePin: newPin,
      });
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_pos_sale($1::uuid, 'Prueba de bloqueo')", [finalSale]),
      );
      expect(await balanceAs(ADMIN_A, checkedBookingId)).toBe(200000);
    } finally {
      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.set_hotel_pos_config($1::uuid, false, false)", [hotelA]),
      );
    }
  });

  it("la venta cargada guarda foto de habitación, código y apellido (0069)", async () => {
    const { rows: roomRows } = await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '101') returning id`,
      [hotelA],
    );
    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
       values ($1, $2, $3, '2027-05-01', '2027-05-04', 'confirmed')`,
      [checkedBookingId, hotelA, roomRows[0].id],
    );

    try {
      const saleId = await sale(RECEP_A, {
        items: [{ product_id: cafeId, quantity: 1 }],
        mode: "charge",
        bookingId: checkedBookingId,
        surname: "Gómez",
      });

      const { rows } = await client.query<{
        booking_code: string | null;
        room_code: string | null;
        guest_last_name: string | null;
      }>(
        "select booking_code, room_code, guest_last_name from public.pos_sales where id = $1",
        [saleId],
      );
      expect(rows[0].booking_code).toBe("POS-0001");
      expect(rows[0].room_code).toBe("101");
      expect(rows[0].guest_last_name).toBe("Gómez");

      await asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.void_pos_sale($1::uuid, 'Prueba de foto')", [saleId]),
      );
    } finally {
      await client.query(
        "delete from public.booking_rooms where booking_id = $1 and room_id = $2",
        [checkedBookingId, roomRows[0].id],
      );
      await client.query("delete from public.rooms where id = $1", [roomRows[0].id]);
    }
  });

  it("check-out con saldo: la base exige motivo y audita una sola vez (0072)", async () => {
    expect(await balanceAs(ADMIN_A, checkedBookingId)).toBeGreaterThan(0);

    const rejected = await expectSqlError(() =>
      asUserCommitting(RECEP_A, (c) =>
        c.query("select public.check_out_booking($1::uuid)", [checkedBookingId]),
      ),
    );
    expect(rejected).toBe("23514");

    await asUserCommitting(RECEP_A, (c) =>
      c.query("select public.check_out_booking($1::uuid, 'Saldo de prueba')", [
        checkedBookingId,
      ]),
    );

    const { rows } = await client.query<{ status: string }>(
      "select status from public.bookings where id = $1",
      [checkedBookingId],
    );
    expect(rows[0].status).toBe("checked_out");

    const audit = await client.query<{ count: string }>(
      "select count(*)::text as count from public.audit_log where entity = 'booking' and entity_id = $1 and action = 'check_out_with_balance'",
      [checkedBookingId],
    );
    expect(Number(audit.rows[0].count)).toBe(1);
  });

  it("aislamiento: el otro hotel no ve productos ni ventas de este", async () => {
    const { asUser } = await import("./helpers");
    const counts = await asUser(ADMIN_B, async (c) => {
      const p = await c.query<{ count: string }>(
        "select count(*)::text as count from public.pos_products where hotel_id = $1",
        [hotelA],
      );
      const s = await c.query<{ count: string }>(
        "select count(*)::text as count from public.pos_sales where hotel_id = $1",
        [hotelA],
      );
      return [Number(p.rows[0].count), Number(s.rows[0].count)];
    });
    expect(counts).toEqual([0, 0]);
  });
});
