import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getRoomPrices, getRoomPricesOrNull } from "../../src/lib/room-prices";

function fakeClient(result: {
  data: Array<Record<string, unknown>> | null;
  error: { message: string } | null;
}): SupabaseClient {
  return {
    rpc: async () => result,
  } as unknown as SupabaseClient;
}

const ROW = {
  room_id: "r1",
  night_cents: 15000,
  extra_guest_cents: 0,
  weekend_night_cents: 15000,
  weekend_extra_cents: 0,
  rate_id: null,
  rate_name: null,
  source: "room",
};

describe("getRoomPricesOrNull (Inicio): error explícito, no mapa vacío", () => {
  it("si la consulta de precios falla devuelve null (el punto no se muestra)", async () => {
    const client = fakeClient({ data: null, error: { message: "boom" } });
    await expect(getRoomPricesOrNull(client, "h1")).resolves.toBeNull();
  });

  it("con datos devuelve el mapa por habitación", async () => {
    const client = fakeClient({ data: [ROW], error: null });
    const map = await getRoomPricesOrNull(client, "h1");
    expect(map?.get("r1")?.night_cents).toBe(15000);
  });

  it("getRoomPrices conserva su comportamiento histórico (vacío ante error)", async () => {
    const client = fakeClient({ data: null, error: { message: "boom" } });
    const map = await getRoomPrices(client, "h1");
    expect(map.size).toBe(0);
  });
});
