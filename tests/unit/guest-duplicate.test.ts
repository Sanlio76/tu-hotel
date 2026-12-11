import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  findPossibleDuplicates,
  guestMatchReasons,
  normalizeGuestName,
  type GuestMatchCandidate,
} from "@/lib/guest-duplicate";

const candidate = (overrides: Partial<GuestMatchCandidate> = {}): GuestMatchCandidate => ({
  id: "g1",
  full_name: "Leonel López",
  email: "leonellp76@gmail.com",
  phone: "+54 9 224 152-6427",
  document: null,
  ...overrides,
});

describe("normalizeGuestName", () => {
  it("saca acentos, mayúsculas y espacios de más", () => {
    expect(normalizeGuestName("  Leonel   LÓPEZ ")).toBe("leonel lopez");
    expect(normalizeGuestName("María-José")).toBe("maria jose");
    expect(normalizeGuestName(null)).toBe("");
  });
});

describe("guestMatchReasons", () => {
  it("mismo nombre con email distinto es posible duplicado", () => {
    expect(
      guestMatchReasons(candidate(), {
        fullName: "leonel lopez",
        email: "otro@correo.com",
      }),
    ).toEqual(["mismo nombre"]);
  });

  it("mismo email NO es posible duplicado (lo resuelve la deduplicación)", () => {
    expect(
      guestMatchReasons(candidate(), {
        fullName: "Leonel López",
        email: " LEONELLP76@gmail.com ",
        phone: "2241526427",
      }),
    ).toEqual([]);
  });

  it("mismo teléfono con distinto formato también coincide", () => {
    expect(
      guestMatchReasons(candidate(), {
        fullName: "Otra Persona",
        email: "nuevo@correo.com",
        phone: "2241526427",
      }),
    ).toEqual(["mismo teléfono"]);
  });

  it("nombre y teléfono distintos no coinciden", () => {
    expect(
      guestMatchReasons(candidate(), {
        fullName: "Juan Pérez",
        email: "juan@correo.com",
        phone: "11 5555 0000",
      }),
    ).toEqual([]);
  });

  it("teléfono corto no alcanza como coincidencia", () => {
    expect(
      guestMatchReasons(candidate({ phone: "12345" }), {
        fullName: "Otra Persona",
        email: "x@correo.com",
        phone: "12345",
      }),
    ).toEqual([]);
  });
});

describe("findPossibleDuplicates", () => {
  it("devuelve solo las fichas con coincidencia y otro email, ordenadas", async () => {
    const rows: GuestMatchCandidate[] = [
      candidate({ id: "a", full_name: "Leonel López", email: "viejo@correo.com" }),
      candidate({
        id: "b",
        full_name: "Leonel Lopez",
        email: "leonellp76@gmail.com",
        phone: "11 0000 0000",
      }),
      candidate({
        id: "c",
        full_name: "María Gómez",
        email: "maria@correo.com",
        phone: "2241526427",
      }),
      candidate({
        id: "d",
        full_name: "Juan Pérez",
        email: "juan@correo.com",
        phone: "11 5555 0000",
      }),
    ];

    const fakeClient = {
      from: () => ({
        select: () => ({
          eq: async () => ({ data: rows }),
        }),
      }),
    } as unknown as SupabaseClient;

    const found = await findPossibleDuplicates(fakeClient, "hotel-1", {
      fullName: "Leonel López",
      email: "nuevo@correo.com",
      phone: "2241526427",
    });

    // a: nombre + teléfono; b: solo nombre; c: solo teléfono; d: sin coincidencia.
    const ids = found.map((f) => f.id).sort();
    expect(ids).toEqual(["a", "b", "c"]);
    expect(found[0].id).toBe("a");
    expect(found[0].reasons).toEqual(["mismo nombre", "mismo teléfono"]);
  });
});
