import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUser, asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let room101: string;
let room102: string;
let room201: string;

const USER_ADMIN_A = "11111111-9999-4999-8999-111111111111";
const USER_ADMIN_B = "22222222-8888-4888-8888-222222222222";
const USER_RECEP_A = "33333333-7777-4777-8777-333333333333";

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

  await createUser(USER_ADMIN_A, "bookings-a@demo.local");
  await createUser(USER_ADMIN_B, "bookings-b@demo.local");
  await createUser(USER_RECEP_A, "bookings-rec@demo.local");

  hotelA = await createHotel(client, "bookings-test-a", "Hotel Reservas A");
  hotelB = await createHotel(client, "bookings-test-b", "Hotel Reservas B");

  await addMember(client, hotelA, USER_ADMIN_A, "hotel_admin");
  await addMember(client, hotelB, USER_ADMIN_B, "hotel_admin");
  await addMember(client, hotelA, USER_RECEP_A, "reception");

  const cat = await client.query<{ id: string }>(
    `insert into public.room_categories (hotel_id, name, code, base_price_cents)
     values ($1, 'Doble', 'doble', 100000) returning id`,
    [hotelA],
  );

  room101 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '101') returning id`,
      [hotelA, cat.rows[0].id],
    )
  ).rows[0].id;
  room102 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, category_id, code) values ($1, $2, '102') returning id`,
      [hotelA, cat.rows[0].id],
    )
  ).rows[0].id;
  room201 = (
    await client.query<{ id: string }>(
      `insert into public.rooms (hotel_id, code) values ($1, '201') returning id`,
      [hotelB],
    )
  ).rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_rooms where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.room_blocks where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.rooms where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.room_categories where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.guests where hotel_id = any($1::uuid[])", [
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

type BookingArgs = {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  roomIds: string[];
  guestId?: string | null;
  guestName?: string | null;
  origin?: string;
  status?: string;
  adults?: number;
  children?: number;
  expiresAt?: string | null;
};

async function createBooking(userId: string, args: BookingArgs): Promise<string> {
  return asUserCommitting(userId, async (c) => {
    const result = await c.query<{ booking_id: string }>(
      `select public.create_booking(
         $1::uuid, $2::date, $3::date, $4::uuid[], $5::uuid, $6::text, $7::text, $8::text,
         $9::integer, $10::integer, $11::text, $12::text, $13::text, $14::timestamptz
       ) as booking_id`,
      [
        args.hotelId,
        args.checkIn,
        args.checkOut,
        args.roomIds,
        args.guestId ?? null,
        args.guestName ?? null,
        null,
        null,
        args.adults ?? 1,
        args.children ?? 0,
        args.origin ?? "phone",
        args.status ?? "confirmed",
        null,
        args.expiresAt ?? null,
      ],
    );
    return result.rows[0].booking_id;
  });
}

/** Mensaje del error de base (para verificar textos visibles al usuario). */
async function sqlErrorMessage(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return (error as { message?: string }).message ?? "";
  }
  throw new Error("Se esperaba un error de base de datos y no ocurrió.");
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const MOJIBAKE = new RegExp("Ã[\u0080-¿]|Ã|Â");

describe("reservas manuales (create_booking)", () => {
  it("crea una reserva confirmada y calcula el total en centavos", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2026-12-01",
      checkOut: "2026-12-04",
      roomIds: [room101],
      guestName: "Juan Pérez",
      origin: "phone",
    });

    expect(id).toBeTruthy();

    const row = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ code: string; status: string; origin: string; total_cents: number }>(
        `select code, status, origin, total_cents from public.bookings where id = $1`,
        [id],
      );
      return r.rows[0];
    });

    expect(row.code).toMatch(/^RG-/);
    expect(row.status).toBe("confirmed");
    expect(row.origin).toBe("phone");
    expect(Number(row.total_cents)).toBe(300000); // 100000 * 3 noches
  });

  it("crea una reserva con varias habitaciones y suma sus precios", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2026-12-10",
      checkOut: "2026-12-11",
      roomIds: [room101, room102],
      guestName: "Ana López",
    });

    const row = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ lines: string; total_cents: number }>(
        `select b.total_cents, count(br.id) as lines
         from public.bookings b
         left join public.booking_rooms br on br.booking_id = b.id
         where b.id = $1 group by b.id`,
        [id],
      );
      return { lines: r.rows[0].lines, total_cents: r.rows[0].total_cents };
    });

    expect(Number(row.lines)).toBe(2);
    expect(Number(row.total_cents)).toBe(200000); // 2 * 100000 * 1 noche
  });

  it("registra el origen de la reserva", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2026-12-15",
      checkOut: "2026-12-16",
      roomIds: [room101],
      guestName: "Walk In",
      origin: "walk_in",
    });

    const origin = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ origin: string }>(
        `select origin from public.bookings where id = $1`,
        [id],
      );
      return r.rows[0].origin;
    });

    expect(origin).toBe("walk_in");
  });

  it("rechaza la sobreventa de la misma habitación", async () => {
    await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2026-12-20",
      checkOut: "2026-12-22",
      roomIds: [room101],
      guestName: "Primero",
    });

    const code = await expectSqlError(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelA,
        checkIn: "2026-12-21",
        checkOut: "2026-12-23",
        roomIds: [room101],
        guestName: "Segundo",
      }),
    );

    expect(code).toBe("23P01");
  });

  it("el rechazo por superposición informa el código de la habitación, sin UUID ni acentos rotos (H3)", async () => {
    const message = await sqlErrorMessage(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelA,
        checkIn: "2026-12-21",
        checkOut: "2026-12-22",
        roomIds: [room101],
        guestName: "Tercero",
      }),
    );
    expect(message).toBe("La habitación 101 ya está reservada en esas fechas");
    expect(message).not.toMatch(UUID);
    expect(message).not.toMatch(MOJIBAKE);
  });

  it("rechaza reservar una habitación bloqueada", async () => {
    await client.query(
      `insert into public.room_blocks (hotel_id, room_id, reason, check_in, check_out)
       values ($1, $2, 'Mantenimiento', '2026-12-20', '2026-12-22')`,
      [hotelA, room102],
    );

    const code = await expectSqlError(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelA,
        checkIn: "2026-12-21",
        checkOut: "2026-12-23",
        roomIds: [room102],
        guestName: "Bloqueada",
      }),
    );

    expect(code).toBe("23P01");
  });

  it("el rechazo por bloqueo informa el código de la habitación, sin UUID ni acentos rotos (H3)", async () => {
    const message = await sqlErrorMessage(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelA,
        checkIn: "2026-12-20",
        checkOut: "2026-12-21",
        roomIds: [room102],
        guestName: "Bloqueada otra vez",
      }),
    );
    expect(message).toBe("La habitación 102 está bloqueada en esas fechas");
    expect(message).not.toMatch(UUID);
  });

  it("los demás mensajes de create_booking salen en UTF-8 correcto (H3)", async () => {
    const sinHabitacion = await sqlErrorMessage(() =>
      createBooking(USER_ADMIN_A, { hotelId: hotelA, checkIn: "2027-01-10", checkOut: "2027-01-11", roomIds: [], guestName: "X Y" }),
    );
    expect(sinHabitacion).toBe("Indicá al menos una habitación");
    const otroHotel = await sqlErrorMessage(() =>
      createBooking(USER_ADMIN_B, { hotelId: hotelA, checkIn: "2027-01-10", checkOut: "2027-01-11", roomIds: [room101], guestName: "X Y" }),
    );
    expect(otroHotel).toBe("No tenés acceso a este hotel");
    const origen = await sqlErrorMessage(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelA, checkIn: "2027-01-10", checkOut: "2027-01-11", roomIds: [room101], guestName: "X Y", origin: "fax",
      }),
    );
    expect(origen).toBe("Origen de reserva inválido");
  });

  it("recepción puede crear reservas", async () => {
    const id = await createBooking(USER_RECEP_A, {
      hotelId: hotelA,
      checkIn: "2026-12-25",
      checkOut: "2026-12-26",
      roomIds: [room101],
      guestName: "Recepcionista",
    });

    expect(id).toBeTruthy();
  });

  it("no se puede crear una reserva para otro hotel", async () => {
    const code = await expectSqlError(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelB,
        checkIn: "2026-12-25",
        checkOut: "2026-12-26",
        roomIds: [room201],
        guestName: "Intruso",
      }),
    );

    expect(code).toBe("42501");
  });

  it("no se puede reservar una habitación de otro hotel", async () => {
    const code = await expectSqlError(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelA,
        checkIn: "2026-12-25",
        checkOut: "2026-12-26",
        roomIds: [room201],
        guestName: "Mezcla",
      }),
    );

    expect(code).toBe("23514");
  });

  it("la restricción de exclusión rechaza superposiciones directas", async () => {
    const booking = await client.query<{ id: string }>(
      `insert into public.bookings (hotel_id, code, check_in, check_out)
       values ($1, 'T-1', '2027-01-10', '2027-01-14') returning id`,
      [hotelA],
    );

    await client.query(
      `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
       values ($1, $2, $3, '2027-01-10', '2027-01-14', 'confirmed')`,
      [booking.rows[0].id, hotelA, room101],
    );

    const code = await expectSqlError(() =>
      client.query(
        `insert into public.booking_rooms (booking_id, hotel_id, room_id, check_in, check_out, status)
         values ($1, $2, $3, '2027-01-12', '2027-01-16', 'confirmed')`,
        [booking.rows[0].id, hotelA, room101],
      ),
    );

    expect(code).toBe("23P01");
  });

  it("el administrador A no ve las reservas del hotel B", async () => {
    await createBooking(USER_ADMIN_B, {
      hotelId: hotelB,
      checkIn: "2026-12-25",
      checkOut: "2026-12-26",
      roomIds: [room201],
      guestName: "Del otro hotel",
    });

    const count = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ count: string }>(
        `select count(*) from public.bookings where hotel_id = $1`,
        [hotelB],
      );
      return Number(r.rows[0].count);
    });

    expect(count).toBe(0);
  });
});

async function expirePending(): Promise<number> {
  return asUserCommitting(USER_ADMIN_A, async (c) => {
    const r = await c.query<{ expire_pending_bookings_for_hotel: number }>(
      "select public.expire_pending_bookings_for_hotel($1::uuid)",
      [hotelA],
    );
    return Number(r.rows[0].expire_pending_bookings_for_hotel);
  });
}

describe("reservas pendientes y vencimiento", () => {
  it("el vencimiento global no es ejecutable por un usuario autenticado", async () => {
    const code = await expectSqlError(() =>
      asUser(USER_ADMIN_A, (c) => c.query("select public.expire_pending_bookings()")),
    );
    expect(code).toBe("42501");
  });

  it("una reserva pendiente retiene inventario", async () => {
    await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-02-10",
      checkOut: "2027-02-11",
      roomIds: [room101],
      guestName: "Pendiente Retiene",
      status: "pending",
      expiresAt: "2026-12-31T00:00:00Z",
    });

    const code = await expectSqlError(() =>
      createBooking(USER_ADMIN_A, {
        hotelId: hotelA,
        checkIn: "2027-02-10",
        checkOut: "2027-02-11",
        roomIds: [room101],
        guestName: "Intento sobre pendiente",
      }),
    );

    expect(code).toBe("23P01");
  });

  it("vence una reserva pendiente vencida y libera la habitación", async () => {
    const pendingId = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-02-15",
      checkOut: "2027-02-16",
      roomIds: [room102],
      guestName: "Vencida",
      status: "pending",
      expiresAt: "2026-11-20T00:00:00Z",
    });

    const expired = await expirePending();
    expect(expired).toBeGreaterThan(0);

    const status = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ status: string }>(
        "select status from public.bookings where id = $1",
        [pendingId],
      );
      return r.rows[0]?.status;
    });
    expect(status).toBe("expired");

    // La habitación quedó libre: una nueva reserva sobre las mismas fechas funciona.
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-02-15",
      checkOut: "2027-02-16",
      roomIds: [room102],
      guestName: "Después de vencer",
    });
    expect(id).toBeTruthy();
  });

  it("no vence una reserva pendiente con vencimiento futuro", async () => {
    const pendingId = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-02-20",
      checkOut: "2027-02-21",
      roomIds: [room101],
      guestName: "Pendiente Futuro",
      status: "pending",
      expiresAt: "2026-12-31T00:00:00Z",
    });

    await expirePending();

    const status = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ status: string }>(
        "select status from public.bookings where id = $1",
        [pendingId],
      );
      return r.rows[0]?.status;
    });
    expect(status).toBe("pending");
  });
});

async function runTransition(
  userId: string,
  fn: "confirm_booking" | "cancel_booking" | "check_in_booking" | "check_out_booking" | "mark_no_show",
  bookingId: string,
): Promise<void> {
  await asUserCommitting(userId, async (c) => {
    // El check-out con saldo exige motivo en la base (0072).
    if (fn === "check_out_booking") {
      await c.query(`select public.${fn}($1::uuid, 'Saldo de la prueba')`, [bookingId]);
    } else if (fn === "mark_no_show") {
      // El no-show de un clic se retiró (0114): siempre con motivo (D-196).
      await c.query("select public.mark_no_show_with_reason($1::uuid, 'No llegó')", [bookingId]);
    } else {
      await c.query(`select public.${fn}($1::uuid)`, [bookingId]);
    }
  });
}

describe("transiciones de reserva", () => {
  it("confirma una reserva pendiente y limpia su vencimiento", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-01",
      checkOut: "2027-06-02",
      roomIds: [room101],
      guestName: "Para Confirmar",
      status: "pending",
      expiresAt: "2026-12-31T00:00:00Z",
    });

    await runTransition(USER_ADMIN_A, "confirm_booking", id);

    const row = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ status: string; expires_at: string | null }>(
        "select status, expires_at from public.bookings where id = $1",
        [id],
      );
      return r.rows[0];
    });

    expect(row.status).toBe("confirmed");
    expect(row.expires_at).toBeNull();
  });

  it("no se puede confirmar una reserva ya confirmada", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-02",
      checkOut: "2027-06-03",
      roomIds: [room101],
      guestName: "Ya Confirmada",
    });

    const code = await expectSqlError(() =>
      runTransition(USER_ADMIN_A, "confirm_booking", id),
    );
    expect(code).toBe("23514");
  });

  it("cancelar libera la habitación", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-10",
      checkOut: "2027-06-11",
      roomIds: [room102],
      guestName: "Para Cancelar",
    });

    await runTransition(USER_ADMIN_A, "cancel_booking", id);

    const rebooked = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-10",
      checkOut: "2027-06-11",
      roomIds: [room102],
      guestName: "Reemplazo",
    });
    expect(rebooked).toBeTruthy();
  });

  it("check-in y check-out completan el ciclo", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-20",
      checkOut: "2027-06-21",
      roomIds: [room101],
      guestName: "Ciclo",
    });

    await runTransition(USER_ADMIN_A, "check_in_booking", id);

    const inStatus = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ status: string }>(
        "select status from public.bookings where id = $1",
        [id],
      );
      return r.rows[0].status;
    });
    expect(inStatus).toBe("checked_in");

    await runTransition(USER_ADMIN_A, "check_out_booking", id);

    const outStatus = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ status: string }>(
        "select status from public.bookings where id = $1",
        [id],
      );
      return r.rows[0].status;
    });
    expect(outStatus).toBe("checked_out");
  });

  it("no-show libera la habitación", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-25",
      checkOut: "2027-06-26",
      roomIds: [room102],
      guestName: "No Show",
    });

    await runTransition(USER_ADMIN_A, "mark_no_show", id);

    const rebooked = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-25",
      checkOut: "2027-06-26",
      roomIds: [room102],
      guestName: "Después del no-show",
    });
    expect(rebooked).toBeTruthy();
  });

  it("las transiciones dejan auditoría", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-06-30",
      checkOut: "2027-07-01",
      roomIds: [room101],
      guestName: "Auditada",
      status: "pending",
      expiresAt: "2026-12-31T00:00:00Z",
    });

    await runTransition(USER_ADMIN_A, "confirm_booking", id);

    const count = await asUser(USER_ADMIN_A, async (c) => {
      const r = await c.query<{ count: string }>(
        `select count(*) from public.audit_log
         where hotel_id = $1 and entity = 'booking' and entity_id = $2 and action = 'confirm'`,
        [hotelA, id],
      );
      return Number(r.rows[0].count);
    });
    expect(count).toBe(1);
  });

  it("un usuario de otro hotel no puede transicionar", async () => {
    const id = await createBooking(USER_ADMIN_A, {
      hotelId: hotelA,
      checkIn: "2027-07-05",
      checkOut: "2027-07-06",
      roomIds: [room101],
      guestName: "Ajeno",
    });

    const code = await expectSqlError(() =>
      runTransition(USER_ADMIN_B, "cancel_booking", id),
    );
    expect(code).toBe("42501");
  });
});
