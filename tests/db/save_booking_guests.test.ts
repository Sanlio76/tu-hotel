import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

/**
 * Guardar personas desde Recepción por RPC (0149). `save_booking_guests`
 * valida sesión, membresía activa, permiso reception.operate, pertenencia y
 * estado en la base, es atómica y audita sin datos personales. Reemplaza la
 * escritura con cliente admin de la acción `saveBookingGuests`.
 */

let client: Client;
let hotelA: string;
let hotelB: string;

const ADMIN_A = "8c000040-0040-4800-8100-000000000040";
const RECEP_A = "8c000041-0041-4800-8100-000000000041";
const CONTENT_A = "8c000042-0042-4800-8100-000000000042";
const ADMIN_B = "8c000043-0043-4800-8100-000000000043";

type GuestPayload = { position: number; full_name: string; document_number: string | null };
type GuestRow = {
  position: number;
  full_name: string;
  document_type: string | null;
  document_number: string | null;
};

async function createUser(id: string, email: string) {
  await client.query(
    `insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing`,
    [id, email],
  );
  await client.query(
    `insert into public.profiles (id, full_name, is_platform_admin)
     values ($1, 'Usuario', false) on conflict (id) do update set is_platform_admin = false`,
    [id],
  );
}

async function makeGuest(hotelId: string, fullName: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.guests (hotel_id, full_name) values ($1, $2) returning id`,
    [hotelId, fullName],
  );
  return rows[0].id;
}

async function makeBooking(
  hotelId: string,
  code: string,
  opts: { adults?: number; children?: number; status?: string; guestId?: string | null } = {},
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (hotel_id, code, guest_id, check_in, check_out, adults, children, status)
     values ($1, $2, $3, '2027-02-01', '2027-02-03', $4, $5, $6) returning id`,
    [
      hotelId,
      code,
      opts.guestId ?? null,
      opts.adults ?? 1,
      opts.children ?? 0,
      opts.status ?? "confirmed",
    ],
  );
  return rows[0].id;
}

async function save(
  user: string | null,
  hotelId: string,
  bookingId: string,
  guests: GuestPayload[],
): Promise<void> {
  await asUserCommitting(user, async (c) => {
    await c.query("select public.save_booking_guests($1, $2, $3::jsonb)", [
      hotelId,
      bookingId,
      JSON.stringify(guests),
    ]);
  });
}

async function guestRows(bookingId: string): Promise<GuestRow[]> {
  const { rows } = await client.query<GuestRow>(
    `select position, full_name, document_type, document_number
     from public.booking_guests where booking_id = $1 order by position`,
    [bookingId],
  );
  return rows;
}

async function seedGuestRow(
  hotelId: string,
  bookingId: string,
  position: number,
  fullName: string,
  documentType: string,
  documentNumber: string | null,
) {
  await client.query(
    `insert into public.booking_guests (hotel_id, booking_id, position, full_name, document_type, document_number)
     values ($1, $2, $3, $4, $5, $6)`,
    [hotelId, bookingId, position, fullName, documentType, documentNumber],
  );
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN_A, "sg-admin-a@demo.local");
  await createUser(RECEP_A, "sg-recep-a@demo.local");
  await createUser(CONTENT_A, "sg-content-a@demo.local");
  await createUser(ADMIN_B, "sg-admin-b@demo.local");
  hotelA = await createHotel(client, "saveguests-a-qa", "Hotel Personas A");
  hotelB = await createHotel(client, "saveguests-b-qa", "Hotel Personas B");
  await addMember(client, hotelA, ADMIN_A, "hotel_admin");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelA, CONTENT_A, "content");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN_A, RECEP_A, CONTENT_A, ADMIN_B],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [ADMIN_A, RECEP_A, CONTENT_A, ADMIN_B],
  ]);
  await client.end();
});

describe("save_booking_guests (0149)", () => {
  it("happy path: inserta por posición con dni, fallback Persona N y audita sin datos personales", async () => {
    const titular = await makeGuest(hotelA, "Titular Demo");
    const bookingId = await makeBooking(hotelA, "QA-SG-OK", {
      adults: 2,
      children: 1,
      guestId: titular,
    });

    await save(ADMIN_A, hotelA, bookingId, [
      { position: 1, full_name: "Ana Demo", document_number: "30111222" },
      { position: 2, full_name: "", document_number: null },
      { position: 3, full_name: "Bebe Demo", document_number: "" },
    ]);

    expect(await guestRows(bookingId)).toEqual([
      { position: 1, full_name: "Ana Demo", document_type: "dni", document_number: "30111222" },
      { position: 2, full_name: "Persona 2", document_type: "dni", document_number: null },
      { position: 3, full_name: "Bebe Demo", document_type: "dni", document_number: null },
    ]);

    const { rows: audits } = await client.query<{
      actor_user_id: string;
      hotel_id: string;
      detail: Record<string, unknown>;
    }>(
      `select actor_user_id, hotel_id, detail from public.audit_log
       where hotel_id = $1 and entity_id = $2 and action = 'booking_guests_updated'
       order by created_at desc limit 1`,
      [hotelA, bookingId],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0].actor_user_id).toBe(ADMIN_A);
    expect(audits[0].hotel_id).toBe(hotelA);
    expect(audits[0].detail).toMatchObject({ positions: [1, 2, 3], count: 3 });
    const serialized = JSON.stringify(audits[0].detail);
    expect(serialized).not.toContain("Ana Demo");
    expect(serialized).not.toContain("30111222");
    expect(serialized).not.toContain("Bebe Demo");
    expect(serialized).not.toContain("Titular Demo");
  });

  it("posición 1 sin nombre válido toma el titular de la ficha (rol reception también puede)", async () => {
    const titular = await makeGuest(hotelA, "Titular Solo");
    const bookingId = await makeBooking(hotelA, "QA-SG-TIT", { guestId: titular });

    await save(RECEP_A, hotelA, bookingId, [
      { position: 1, full_name: "", document_number: null },
    ]);

    expect(await guestRows(bookingId)).toEqual([
      { position: 1, full_name: "Titular Solo", document_type: "dni", document_number: null },
    ]);
  });

  it("con fila previa conserva nombre/documento si lo enviado no alcanza y no toca document_type", async () => {
    const bookingId = await makeBooking(hotelA, "QA-SG-UPD", { adults: 2 });
    await seedGuestRow(hotelA, bookingId, 1, "Previo Uno", "passport", "20999888");
    await seedGuestRow(hotelA, bookingId, 2, "Previa Dos", "dni", null);

    // Nada válido en la 1: no se escribe.
    await save(ADMIN_A, hotelA, bookingId, [
      { position: 1, full_name: "", document_number: null },
    ]);
    expect(await guestRows(bookingId)).toEqual([
      { position: 1, full_name: "Previo Uno", document_type: "passport", document_number: "20999888" },
      { position: 2, full_name: "Previa Dos", document_type: "dni", document_number: null },
    ]);

    // Solo documento en la 1 (conserva nombre y tipo) y solo nombre en la 2.
    await save(ADMIN_A, hotelA, bookingId, [
      { position: 1, full_name: "", document_number: "40123456" },
      { position: 2, full_name: "Nombre Nuevo", document_number: "" },
    ]);
    expect(await guestRows(bookingId)).toEqual([
      { position: 1, full_name: "Previo Uno", document_type: "passport", document_number: "40123456" },
      { position: 2, full_name: "Nombre Nuevo", document_type: "dni", document_number: null },
    ]);
  });

  it("usuario de A con reserva de B: no existe en su hotel y nada cambia en B", async () => {
    const bookingB = await makeBooking(hotelB, "QA-SG-B", { adults: 1 });
    await seedGuestRow(hotelB, bookingB, 1, "De B Intocable", "dni", "11111111");

    // hotel_id propio (A) + reserva de B: la búsqueda acotada no la encuentra.
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelA, bookingB, [
          { position: 1, full_name: "Intruso Demo", document_number: "99999999" },
        ]),
      ),
    ).toBe("P0002");

    // hotel_id de B con usuario sin membresía en B: 42501.
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelB, bookingB, [
          { position: 1, full_name: "Intruso Demo", document_number: "99999999" },
        ]),
      ),
    ).toBe("42501");

    expect(await guestRows(bookingB)).toEqual([
      { position: 1, full_name: "De B Intocable", document_type: "dni", document_number: "11111111" },
    ]);
  });

  it("sin permiso reception.operate (rol contenido) → 42501 y sin cambios", async () => {
    const bookingId = await makeBooking(hotelA, "QA-SG-NP", { adults: 1 });

    expect(
      await expectSqlError(() =>
        save(CONTENT_A, hotelA, bookingId, [
          { position: 1, full_name: "Sin Permiso", document_number: null },
        ]),
      ),
    ).toBe("42501");
    expect(await guestRows(bookingId)).toEqual([]);
  });

  it("sin sesión → 42501", async () => {
    const bookingId = await makeBooking(hotelA, "QA-SG-NS", { adults: 1 });

    expect(
      await expectSqlError(() =>
        save(null, hotelA, bookingId, [
          { position: 1, full_name: "Anon Demo", document_number: null },
        ]),
      ),
    ).toBe("42501");
    expect(await guestRows(bookingId)).toEqual([]);
  });

  it("rechaza pending/cancelled/expired/no_show/checked_out y admite checked_in", async () => {
    for (const status of ["pending", "cancelled", "expired", "no_show", "checked_out"]) {
      const bookingId = await makeBooking(hotelA, `QA-SG-${status.toUpperCase()}`, {
        adults: 1,
        status,
      });

      expect(
        await expectSqlError(() =>
          save(ADMIN_A, hotelA, bookingId, [
            { position: 1, full_name: "No Debe", document_number: null },
          ]),
        ),
      ).toBe("23514");
      expect(await guestRows(bookingId)).toEqual([]);
    }

    const inHouse = await makeBooking(hotelA, "QA-SG-IN", { adults: 1, status: "checked_in" });
    await save(ADMIN_A, hotelA, inHouse, [
      { position: 1, full_name: "En Casa", document_number: null },
    ]);
    expect(await guestRows(inHouse)).toEqual([
      { position: 1, full_name: "En Casa", document_type: "dni", document_number: null },
    ]);
  });

  it("atomicidad: si una posición falla no queda nada a medias", async () => {
    const bookingId = await makeBooking(hotelA, "QA-SG-AT", { adults: 2 });

    // La primera posición es válida; la segunda trae un documento demasiado largo.
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelA, bookingId, [
          { position: 1, full_name: "Valida Uno", document_number: "30111222" },
          { position: 2, full_name: "Valida Dos", document_number: "x".repeat(41) },
        ]),
      ),
    ).toBe("23514");
    expect(await guestRows(bookingId)).toEqual([]);

    // Posición duplicada y cantidad fuera de rango: tampoco escriben nada.
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelA, bookingId, [
          { position: 1, full_name: "Uno Demo", document_number: null },
          { position: 1, full_name: "Otro Demo", document_number: null },
        ]),
      ),
    ).toBe("23514");
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelA, bookingId, [
          { position: 1, full_name: "Uno Demo", document_number: null },
          { position: 2, full_name: "Dos Demo", document_number: null },
          { position: 3, full_name: "Tres Demo", document_number: null },
        ]),
      ),
    ).toBe("23514");
    expect(await guestRows(bookingId)).toEqual([]);
  });

  it("paridad con la acción original: nombre corto, sin documento, fila previa y fila nueva", async () => {
    // Espeja el loop viejo (posiciones 1..esperado) de `saveBookingGuests`
    // ante el mismo formulario:
    // - fila previa + nombre corto (1 char) + sin documento => no escribe
    // - fila previa + nombre válido + sin documento => solo cambia el nombre
    // - fila nueva + nombre corto + sin documento => inserta "Persona N"
    // - fila nueva + nombre válido + sin documento => inserta ese nombre
    const bookingId = await makeBooking(hotelA, "QA-SG-PAR", { adults: 4 });
    await seedGuestRow(hotelA, bookingId, 1, "Previo Uno", "passport", "20999888");
    await seedGuestRow(hotelA, bookingId, 2, "Previa Dos", "dni", "20111222");

    await save(ADMIN_A, hotelA, bookingId, [
      { position: 1, full_name: "X", document_number: null },
      { position: 2, full_name: "Nombre Valido", document_number: "" },
      { position: 3, full_name: "Y", document_number: null },
      { position: 4, full_name: "Cuatro Demo", document_number: null },
    ]);

    expect(await guestRows(bookingId)).toEqual([
      { position: 1, full_name: "Previo Uno", document_type: "passport", document_number: "20999888" },
      { position: 2, full_name: "Nombre Valido", document_type: "dni", document_number: "20111222" },
      { position: 3, full_name: "Persona 3", document_type: "dni", document_number: null },
      { position: 4, full_name: "Cuatro Demo", document_type: "dni", document_number: null },
    ]);

    const { rows: audits } = await client.query<{ detail: Record<string, unknown> }>(
      `select detail from public.audit_log
       where hotel_id = $1 and entity_id = $2 and action = 'booking_guests_updated'
       order by created_at desc limit 1`,
      [hotelA, bookingId],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0].detail).toMatchObject({ positions: [2, 3, 4], count: 3 });
  });

  it("paridad documento corto: sin rechazo nuevo en la RPC; manda el check de la tabla (3..40) como antes", async () => {
    // Fila nueva con documento de 2 caracteres: la acción original lo
    // intentaba guardar y reventaba contra el CHECK de la tabla.
    const nueva = await makeBooking(hotelA, "QA-SG-PAR-DOC1", { adults: 1 });
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelA, nueva, [
          { position: 1, full_name: "Con Doc Corto", document_number: "12" },
        ]),
      ),
    ).toBe("23514");
    expect(await guestRows(nueva)).toEqual([]);

    // Fila previa: el UPDATE con documento corto tampoco se aplica (como antes).
    const previa = await makeBooking(hotelA, "QA-SG-PAR-DOC2", { adults: 1 });
    await seedGuestRow(hotelA, previa, 1, "Previo Doc", "dni", "20111222");
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelA, previa, [
          { position: 1, full_name: "Otro Nombre", document_number: "12" },
        ]),
      ),
    ).toBe("23514");
    expect(await guestRows(previa)).toEqual([
      { position: 1, full_name: "Previo Doc", document_type: "dni", document_number: "20111222" },
    ]);
  });

  it("sin escritura no hay auditoría; módulo de Recepción deshabilitado → 42501 sin escribir", async () => {
    const bookingId = await makeBooking(hotelA, "QA-SG-NOW", { adults: 1 });
    await seedGuestRow(hotelA, bookingId, 1, "Sin Cambio", "dni", "20111222");

    await save(ADMIN_A, hotelA, bookingId, [
      { position: 1, full_name: "", document_number: null },
    ]);
    const { rows: audits } = await client.query<{ n: number }>(
      `select count(*)::int as n from public.audit_log
       where entity_id = $1 and action = 'booking_guests_updated'`,
      [bookingId],
    );
    expect(audits[0].n).toBe(0);

    // Hotel configurado sin el módulo reception en enabled_modules.
    const hotelOff = await createHotel(client, "saveguests-off-qa", "Hotel Sin Recepcion");
    await addMember(client, hotelOff, ADMIN_A, "hotel_admin");
    await client.query(
      `update public.hotels
       set settings = coalesce(settings, '{}'::jsonb) || '{"modules_configured": true}'::jsonb,
           enabled_modules = '{}'
       where id = $1`,
      [hotelOff],
    );
    const offBooking = await makeBooking(hotelOff, "QA-SG-OFF", { adults: 1 });
    expect(
      await expectSqlError(() =>
        save(ADMIN_A, hotelOff, offBooking, [
          { position: 1, full_name: "No Debe Guardar", document_number: null },
        ]),
      ),
    ).toBe("42501");
    expect(await guestRows(offBooking)).toEqual([]);

    // Con el módulo habilitado, la misma llamada funciona.
    await client.query(
      `update public.hotels set enabled_modules = '{reception}' where id = $1`,
      [hotelOff],
    );
    await save(ADMIN_A, hotelOff, offBooking, [
      { position: 1, full_name: "Ahora Si", document_number: null },
    ]);
    expect(await guestRows(offBooking)).toEqual([
      { position: 1, full_name: "Ahora Si", document_type: "dni", document_number: null },
    ]);
  });
});
