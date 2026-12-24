import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import {
  asAnon,
  asServiceCommitting,
  asUserCommitting,
  expectSqlError,
  superuserClient,
} from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelA: string;
let hotelB: string;
let hotelUnpub: string;
let bookingA: string;

const ADMIN_A = "66111111-1111-4111-8111-111111111111";
const RECEP_A = "66222222-2222-4222-8222-222222222222";
const ADMIN_B = "66333333-3333-4333-8333-333333333333";
const GUEST_A = "66444444-4444-4444-8444-444444444444";
const BOOKING_A = "66555555-5555-4555-8555-555555555555";
const ARR_RE = /^ARR-[0-9A-F]{10}$/;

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

type SubmitResult = { registration_code: string };

async function submitService(
  hotelId: string,
  code: string,
  kind: string,
  value: string,
  ipKey: string,
): Promise<SubmitResult> {
  const rows = await asServiceCommitting(async (c) => {
    const r = await c.query<SubmitResult>(
      `select registration_code from public.submit_withdrawal_request($1::uuid, $2, $3, $4, $5)`,
      [hotelId, code, kind, value, ipKey],
    );
    return r.rows;
  });
  return rows[0];
}

beforeAll(async () => {
  client = await superuserClient();
  await createUser(ADMIN_A, "arr-admin-a@demo.local");
  await createUser(RECEP_A, "arr-recep-a@demo.local");
  await createUser(ADMIN_B, "arr-admin-b@demo.local");

  hotelA = await createHotel(client, "arr-hotel-a", "Hotel Arr A");
  hotelB = await createHotel(client, "arr-hotel-b", "Hotel Arr B");
  hotelUnpub = await createHotel(client, "arr-hotel-unpub", "Hotel Arr Sin Publicar");
  await client.query("update public.hotels set published = true where id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);

  await addMember(client, hotelA, ADMIN_A, "hotel_admin");
  await addMember(client, hotelA, RECEP_A, "reception");
  await addMember(client, hotelB, ADMIN_B, "hotel_admin");

  await client.query(
    `insert into public.guests (id, hotel_id, full_name, email, phone)
     values ($1, $2, 'Huésped Arr', 'huesped@ejemplo.com', '+54 9 2241 526427')
     on conflict (id) do nothing`,
    [GUEST_A, hotelA],
  );
  const { rows } = await client.query<{ id: string }>(
    `insert into public.bookings (id, hotel_id, code, guest_id, check_in, check_out, adults, children, status, total_cents, origin)
     values ($1, $2, 'RG-900001', $3, '2027-01-10', '2027-01-12', 2, 0, 'confirmed', 100000, 'web')
     returning id`,
    [BOOKING_A, hotelA, GUEST_A],
  );
  bookingA = rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  // audit_log es inmutable por trigger: en la base de pruebas se limpia con
  // replication_role (solo superusuario local de test).
  await client.query("set session_replication_role = replica");
  try {
    await client.query("delete from public.audit_log where hotel_id = any($1::uuid[])", [
      [hotelA, hotelB, hotelUnpub],
    ]);
    await client.query("delete from public.notifications where hotel_id = any($1::uuid[])", [
      [hotelA, hotelB, hotelUnpub],
    ]);
    await client.query("delete from public.bookings where hotel_id = any($1::uuid[])", [
      [hotelA, hotelB, hotelUnpub],
    ]);
    await client.query("delete from public.guests where hotel_id = any($1::uuid[])", [
      [hotelA, hotelB, hotelUnpub],
    ]);
    await client.query("delete from public.hotels where id = any($1::uuid[])", [
      [hotelA, hotelB, hotelUnpub],
    ]);
    await client.query("delete from public.memberships where hotel_id = any($1::uuid[])", [
      [hotelA, hotelB, hotelUnpub],
    ]);
    await client.query("delete from public.roles where hotel_id = any($1::uuid[])", [
      [hotelA, hotelB, hotelUnpub],
    ]);
    await client.query("delete from public.profiles where id = any($1::uuid[])", [
      [ADMIN_A, RECEP_A, ADMIN_B],
    ]);
    await client.query("delete from auth.users where id = any($1::uuid[])", [
      [ADMIN_A, RECEP_A, ADMIN_B],
    ]);
  } finally {
    await client.query("set session_replication_role = origin");
    await client.end();
  }
});

describe("submit_withdrawal_request (0159): permisos", () => {
  it("anon no puede ejecutar el registro (solo service_role)", async () => {
    const code = await expectSqlError(() =>
      asAnon((c) =>
        c.query("select public.submit_withdrawal_request($1::uuid, 'RG-900001', 'email', 'a@b.com', 'k')", [
          hotelA,
        ]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("authenticated tampoco (la llama el servidor, nunca el cliente)", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.submit_withdrawal_request($1::uuid, 'RG-900001', 'email', 'a@b.com', 'k')", [
          hotelA,
        ]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("anon no puede consumir el contador", async () => {
    const code = await expectSqlError(() =>
      asAnon((c) => c.query("select public.consume_withdrawal_attempt('k')")),
    );
    expect(code).toBe("42501");
  });
});

describe("submit_withdrawal_request (0159): registro y respuesta uniforme", () => {
  it("con coincidencia devuelve el código ARR y la fila queda vinculada", async () => {
    const r = await submitService(hotelA, "RG-900001", "email", "  HUESPED@Ejemplo.COM ", "arr-ip-match-1");
    expect(r.registration_code).toMatch(ARR_RE);

    const { rows } = await client.query<{
      matched: boolean;
      booking_id: string | null;
      entered_code: string;
    }>(
      `select matched, booking_id, entered_code from public.withdrawal_requests
       where registration_code = $1`,
      [r.registration_code],
    );
    expect(rows[0].matched).toBe(true);
    expect(rows[0].booking_id).toBe(bookingA);
    expect(rows[0].entered_code).toBe("RG-900001");
  });

  it("sin coincidencia devuelve exactamente lo mismo (código ARR) y guarda el código escrito", async () => {
    const r = await submitService(hotelA, "RG-999999", "email", "nadie@ejemplo.com", "arr-ip-nomatch-1");
    expect(r.registration_code).toMatch(ARR_RE);

    const { rows } = await client.query<{
      matched: boolean;
      booking_id: string | null;
      entered_code: string;
    }>(
      `select matched, booking_id, entered_code from public.withdrawal_requests
       where registration_code = $1`,
      [r.registration_code],
    );
    expect(rows[0].matched).toBe(false);
    expect(rows[0].booking_id).toBeNull();
    expect(rows[0].entered_code).toBe("RG-999999");
  });

  it("el código de otro hotel no coincide en este", async () => {
    const r = await submitService(hotelB, "RG-900001", "email", "huesped@ejemplo.com", "arr-ip-cross-1");
    expect(r.registration_code).toMatch(ARR_RE);
    const { rows } = await client.query<{ matched: boolean }>(
      "select matched from public.withdrawal_requests where registration_code = $1",
      [r.registration_code],
    );
    expect(rows[0].matched).toBe(false);
  });

  it("un hotel sin publicar (o inexistente) no registra", async () => {
    const codeUnpub = await expectSqlError(() =>
      asServiceCommitting((c) =>
        c.query("select public.submit_withdrawal_request($1::uuid, 'RG-1', 'email', 'a@b.com', 'arr-ip-x')", [
          hotelUnpub,
        ]),
      ),
    );
    expect(codeUnpub).toBe("23514");

    const codeMissing = await expectSqlError(() =>
      asServiceCommitting((c) =>
        c.query(
          "select public.submit_withdrawal_request('66000000-0000-4000-8000-000000000000'::uuid, 'RG-1', 'email', 'a@b.com', 'arr-ip-x')",
        ),
      ),
    );
    expect(codeMissing).toBe("23514");
  });
});

describe("submit_withdrawal_request (0159): límite atómico por IP", () => {
  it("la IP de este hotel permite 10 por hora y la 11ª se frena; otra IP sigue", async () => {
    for (let i = 0; i < 10; i++) {
      const r = await submitService(
        hotelB,
        "RG-800000",
        "email",
        "x@ejemplo.com",
        "arr-ip-limit",
      );
      expect(r.registration_code).toMatch(ARR_RE);
    }

    const code = await expectSqlError(() =>
      submitService(hotelB, "RG-800000", "email", "x@ejemplo.com", "arr-ip-limit"),
    );
    expect(code).toBe("53400");

    // El código no se bloquea por sí solo: desde otra IP el mismo código entra.
    const r = await submitService(hotelB, "RG-800000", "email", "x@ejemplo.com", "arr-ip-limit-otra");
    expect(r.registration_code).toMatch(ARR_RE);
  });
});

describe("withdrawal_requests (0159): lectura y aislamiento", () => {
  it("el admin del hotel lee los suyos; el de otro hotel no ve nada del primero (RLS)", async () => {
    const own = await asUserCommitting(ADMIN_A, async (c) => {
      const r = await c.query<{ n: string }>(
        "select count(*)::text as n from public.withdrawal_requests where hotel_id = $1",
        [hotelA],
      );
      return r.rows[0].n;
    });
    expect(Number(own)).toBeGreaterThanOrEqual(2);

    const foreign = await asUserCommitting(ADMIN_B, async (c) => {
      const r = await c.query<{ n: string }>(
        "select count(*)::text as n from public.withdrawal_requests where hotel_id = $1",
        [hotelA],
      );
      return r.rows[0].n;
    });
    expect(foreign).toBe("0");
  });

  it("el hotel lee las columnas del panel pero no ip_key (grant por columnas, 0159)", async () => {
    const okRows = await asUserCommitting(ADMIN_A, async (c) => {
      const r = await c.query<{ registration_code: string }>(
        "select registration_code from public.withdrawal_requests where hotel_id = $1 limit 1",
        [hotelA],
      );
      return r.rows;
    });
    expect(okRows.length).toBeGreaterThanOrEqual(1);
    expect(okRows[0].registration_code).toMatch(ARR_RE);

    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN_A, (c) =>
        c.query("select ip_key from public.withdrawal_requests where hotel_id = $1 limit 1", [hotelA]),
      ),
    );
    expect(code).toBe("42501");
  });

  it("nadie inserta directo en la tabla (ni el hotel ni service_role)", async () => {
    const codeUser = await expectSqlError(() =>
      asUserCommitting(ADMIN_A, (c) =>
        c.query(
          `insert into public.withdrawal_requests (hotel_id, entered_code, contact_kind, contact_value, ip_key)
           values ($1, 'RG-1', 'email', 'a@b.com', 'k')`,
          [hotelA],
        ),
      ),
    );
    expect(codeUser).toBe("42501");

    const codeService = await expectSqlError(() =>
      asServiceCommitting((c) =>
        c.query(
          `insert into public.withdrawal_requests (hotel_id, entered_code, contact_kind, contact_value, ip_key)
           values ($1, 'RG-1', 'email', 'a@b.com', 'k')`,
          [hotelA],
        ),
      ),
    );
    expect(codeService).toBe("42501");
  });
});

describe("resolve_withdrawal_request (0159)", () => {
  it("bookings.manage resuelve (estado + nota) y audita; view solo no puede", async () => {
    const r = await submitService(hotelA, "RG-900001", "phone", "+54 9 2241 526427", "arr-ip-resolve-1");
    const { rows } = await client.query<{ id: string; matched: boolean }>(
      "select id, matched from public.withdrawal_requests where registration_code = $1",
      [r.registration_code],
    );
    expect(rows[0].matched).toBe(true);
    const requestId = rows[0].id;

    const denied = await expectSqlError(() =>
      asUserCommitting(RECEP_A, (c) =>
        c.query("select public.resolve_withdrawal_request($1::uuid, 'in_review', '')", [requestId]),
      ),
    );
    expect(denied).toBe("42501");

    await asUserCommitting(ADMIN_A, (c) =>
      c.query("select public.resolve_withdrawal_request($1::uuid, 'resolved', 'Devuelto.')", [requestId]),
    );

    const after = await client.query<{
      status: string;
      resolution_note: string | null;
      resolved_by: string | null;
    }>(
      "select status, resolution_note, resolved_by from public.withdrawal_requests where id = $1",
      [requestId],
    );
    expect(after.rows[0].status).toBe("resolved");
    expect(after.rows[0].resolution_note).toBe("Devuelto.");
    expect(after.rows[0].resolved_by).toBe(ADMIN_A);

    const audit = await client.query<{ count: string }>(
      "select count(*)::text as count from public.audit_log where entity = 'withdrawal_request' and hotel_id = $1",
      [hotelA],
    );
    expect(Number(audit.rows[0].count)).toBeGreaterThanOrEqual(1);

    // El admin del otro hotel tampoco puede resolverlo (aislamiento).
    const crossDenied = await expectSqlError(() =>
      asUserCommitting(ADMIN_B, (c) =>
        c.query("select public.resolve_withdrawal_request($1::uuid, 'rejected', '')", [requestId]),
      ),
    );
    expect(crossDenied).toBe("42501");
  });

  it("un estado inválido se rechaza", async () => {
    const r = await submitService(hotelA, "RG-900001", "email", "huesped@ejemplo.com", "arr-ip-resolve-2");
    const { rows } = await client.query<{ id: string }>(
      "select id from public.withdrawal_requests where registration_code = $1",
      [r.registration_code],
    );
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN_A, (c) =>
        c.query("select public.resolve_withdrawal_request($1::uuid, 'borrado', '')", [rows[0].id]),
      ),
    );
    expect(code).toBe("23514");
  });
});

describe("submit_withdrawal_request (0159): avisos agrupados", () => {
  it("los pedidos repetidos de la misma reserva generan un solo aviso vigente", async () => {
    await submitService(hotelA, "RG-900001", "email", "huesped@ejemplo.com", "arr-ip-group-1");
    await submitService(hotelA, "RG-900001", "email", "huesped@ejemplo.com", "arr-ip-group-2");

    const { rows } = await client.query<{ n: string }>(
      `select count(*)::text as n from public.notifications
       where hotel_id = $1 and type = 'withdrawal' and read is false
         and body like '%RG-900001%'`,
      [hotelA],
    );
    expect(rows[0].n).toBe("1");
  });

  it("los sin coincidencia se agrupan en un solo aviso de «Sin coincidencia»", async () => {
    for (let i = 0; i < 3; i++) {
      await submitService(hotelB, `RG-70000${i}`, "email", "x@ejemplo.com", `arr-ip-group-nomatch-${i}`);
    }
    const { rows } = await client.query<{ n: string }>(
      `select count(*)::text as n from public.notifications
       where hotel_id = $1 and type = 'withdrawal' and read is false
         and body like 'Sin coincidencia%'`,
      [hotelB],
    );
    expect(rows[0].n).toBe("1");
  });
});
