import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { asUserCommitting, expectSqlError, superuserClient } from "./helpers";
import { addMember, createHotel } from "./fixtures";

let client: Client;
let hotelId: string;

const ADMIN = "12121212-1212-4121-8121-121212121212";
const RECEP = "34343434-3434-4343-8343-343434343434";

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
  await createUser(ADMIN, "legal-admin@demo.local");
  await createUser(RECEP, "legal-recep@demo.local");
  hotelId = await createHotel(client, "legal-hotel", "Hotel Legal");
  await addMember(client, hotelId, ADMIN, "hotel_admin");
  await addMember(client, hotelId, RECEP, "reception");
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.memberships where hotel_id = $1", [hotelId]);
  await client.query("delete from public.roles where hotel_id = $1", [hotelId]);
  await client.query("delete from public.profiles where id = any($1::uuid[])", [
    [ADMIN, RECEP],
  ]);
  await client.query("delete from auth.users where id = any($1::uuid[])", [
    [ADMIN, RECEP],
  ]);
  await client.end();
});

describe("set_hotel_legal_data (0064)", () => {
  it("settings.manage guarda los datos y audita sin valores", async () => {
    await asUserCommitting(ADMIN, (c) =>
      c.query(
        "select public.set_hotel_legal_data($1::uuid, 'Hotel Legal SRL', '30-12345678-9', 'Calle Falsa 123, Chascomús', 'Privacidad@Hotel.local')",
        [hotelId],
      ),
    );

    const { rows } = await client.query<{
      legal_name: string;
      legal_cuit: string;
      legal_email: string;
    }>(
      `select settings->>'legal_name' as legal_name,
              settings->>'legal_cuit' as legal_cuit,
              settings->>'legal_email' as legal_email
       from public.hotels where id = $1`,
      [hotelId],
    );
    expect(rows[0].legal_name).toBe("Hotel Legal SRL");
    expect(rows[0].legal_cuit).toBe("30-12345678-9");
    expect(rows[0].legal_email).toBe("privacidad@hotel.local");

    const audit = await client.query<{ count: string }>(
      "select count(*)::text as count from public.audit_log where entity = 'legal_data' and hotel_id = $1",
      [hotelId],
    );
    expect(Number(audit.rows[0].count)).toBeGreaterThanOrEqual(1);
  });

  it("un rol sin settings.manage no puede guardarlos", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query(
          "select public.set_hotel_legal_data($1::uuid, 'X', '1', 'Y', 'a@b.co')",
          [hotelId],
        ),
      ),
    );
    expect(code).toBe("42501");
  });

  it("un email inválido se rechaza", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query(
          "select public.set_hotel_legal_data($1::uuid, 'X', '1', 'Y', 'no-es-email')",
          [hotelId],
        ),
      ),
    );
    expect(code).toBe("23514");
  });
});

describe("set_hotel_terms_texts (0158)", () => {
  it("settings.manage guarda los textos en settings y audita", async () => {
    await asUserCommitting(ADMIN, (c) =>
      c.query(
        `select public.set_hotel_terms_texts($1::uuid, 'Cancelación hasta 72 h antes.', 'Cancellation up to 72h before.', '', '', 'No aceptamos mascotas.', '', 'Silencio desde las 23 h.', '')`,
        [hotelId],
      ),
    );

    const { rows } = await client.query<{
      cancellation_es: string;
      cancellation_en: string;
      minors_es: string | null;
      pets_es: string;
      rules_es: string;
    }>(
      `select settings->>'terms_cancellation_es' as cancellation_es,
              settings->>'terms_cancellation_en' as cancellation_en,
              settings->>'terms_minors_es' as minors_es,
              settings->>'terms_pets_es' as pets_es,
              settings->>'terms_rules_es' as rules_es
       from public.hotels where id = $1`,
      [hotelId],
    );
    expect(rows[0].cancellation_es).toBe("Cancelación hasta 72 h antes.");
    expect(rows[0].cancellation_en).toBe("Cancellation up to 72h before.");
    expect(rows[0].minors_es).toBeNull();
    expect(rows[0].pets_es).toBe("No aceptamos mascotas.");
    expect(rows[0].rules_es).toBe("Silencio desde las 23 h.");

    const audit = await client.query<{ count: string }>(
      "select count(*)::text as count from public.audit_log where entity = 'terms_texts' and hotel_id = $1",
      [hotelId],
    );
    expect(Number(audit.rows[0].count)).toBeGreaterThanOrEqual(1);
  });

  it("un rol sin settings.manage no puede guardarlos", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(RECEP, (c) =>
        c.query(
          "select public.set_hotel_terms_texts($1::uuid, 'X', '', '', '', '', '', '', '')",
          [hotelId],
        ),
      ),
    );
    expect(code).toBe("42501");
  });

  it("un texto demasiado largo se rechaza", async () => {
    const code = await expectSqlError(() =>
      asUserCommitting(ADMIN, (c) =>
        c.query("select public.set_hotel_terms_texts($1::uuid, $2, '', '', '', '', '', '', '')", [
          hotelId,
          "x".repeat(4001),
        ]),
      ),
    );
    expect(code).toBe("23514");
  });
});
