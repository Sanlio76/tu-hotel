import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { expectSqlError, superuserClient } from "./helpers";

let client: Client;
let hotelA: string;
let hotelB: string;

const ROOM = "101";

beforeAll(async () => {
  client = await superuserClient();

  const a = await client.query<{ id: string }>(
    `insert into public.hotels (slug, name) values ('proto-exclusion-a', 'Proto A') returning id`,
  );
  const b = await client.query<{ id: string }>(
    `insert into public.hotels (slug, name) values ('proto-exclusion-b', 'Proto B') returning id`,
  );

  hotelA = a.rows[0].id;
  hotelB = b.rows[0].id;
});

afterAll(async () => {
  if (!client) return;
  await client.query("delete from public.booking_room_holds where hotel_id = any($1::uuid[])", [
    [hotelA, hotelB],
  ]);
  // Los hoteles quedan: la auditoría es inmutable y la base es efímera.
  await client.end();
});

async function insertHold(
  hotelId: string,
  from: string,
  to: string,
  status = "pending",
) {
  await client.query(
    `insert into public.booking_room_holds (hotel_id, room_ref, stay, status)
     values ($1, $2, daterange($3, $4, '[)'), $5)`,
    [hotelId, ROOM, from, to, status],
  );
}

describe("restricción de exclusión por fechas y habitación", () => {
  it("rechaza dos estadías superpuestas en la misma habitación", async () => {
    await insertHold(hotelA, "2026-12-01", "2026-12-05");

    const code = await expectSqlError(() =>
      insertHold(hotelA, "2026-12-03", "2026-12-08"),
    );

    expect(code).toBe("23P01");
  });

  it("acepta estadías contiguas (salida y entrada el mismo día)", async () => {
    await expect(
      insertHold(hotelA, "2026-12-05", "2026-12-08"),
    ).resolves.toBeUndefined();
  });

  it("permite la misma habitación y fechas en otro hotel", async () => {
    await expect(
      insertHold(hotelB, "2026-12-01", "2026-12-05"),
    ).resolves.toBeUndefined();
  });

  it("una retención cancelada no bloquea el inventario", async () => {
    await expect(
      insertHold(hotelA, "2026-12-20", "2026-12-22", "cancelled"),
    ).resolves.toBeUndefined();

    await expect(
      insertHold(hotelA, "2026-12-20", "2026-12-22", "confirmed"),
    ).resolves.toBeUndefined();
  });
});
