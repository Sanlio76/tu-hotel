import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  WEB_PAYMENT_ATTEMPT_LIMITS,
  bookingCounterKey,
  consumeWebPaymentAttempt,
  ipCounterKey,
  normalizeBookingCode,
} from "@/lib/payment-attempt-limit";

// Propuesta 0154: el helper hashea la IP (HMAC con secreto fuera del
// repo), construye claves por hotel+código / hotel+IP y corta
// (fail-closed) ante cualquier fallo del contador.
const HOTEL = "11111111-1111-4111-8111-111111111111";
const SECRET = "test-secret-no-valido-en-produccion";

function fakeAdmin(result: { data?: unknown; error?: unknown; throws?: boolean }) {
  const rpc = vi.fn(async () => {
    if (result.throws) throw new Error("red caída");
    return {
      data: result.data ?? null,
      error: result.error ?? null,
    };
  });
  return { admin: { rpc } as unknown as SupabaseClient, rpc };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("claves del contador (0154)", () => {
  it("normaliza el código y arma la clave por hotel + código", () => {
    expect(normalizeBookingCode(" ab12 ")).toBe("AB12");
    expect(bookingCounterKey(HOTEL, " ab12 ")).toBe(`${HOTEL}:AB12`);
  });

  it("la clave de IP es HMAC determinístico: no contiene la IP y depende del secreto", () => {
    const a = ipCounterKey(HOTEL, "203.0.113.7", SECRET);
    const b = ipCounterKey(HOTEL, "203.0.113.7", SECRET);
    const otroSecreto = ipCounterKey(HOTEL, "203.0.113.7", "otro-secreto");
    const otroHotel = ipCounterKey(
      "22222222-2222-4222-8222-222222222222",
      "203.0.113.7",
      SECRET,
    );
    expect(a).toBe(b);
    expect(a).not.toContain("203.0.113.7");
    expect(a).toMatch(new RegExp(`^${HOTEL}:[0-9a-f]{64}$`));
    expect(otroSecreto).not.toBe(a);
    expect(otroHotel).not.toBe(a);
  });
});

describe("consumeWebPaymentAttempt (fail-closed)", () => {
  it("con RPC en true permite y pasa los topes por defecto", async () => {
    const { admin, rpc } = fakeAdmin({ data: true });
    const ok = await consumeWebPaymentAttempt(admin, {
      hotelId: HOTEL,
      code: " ab12 ",
      ip: "203.0.113.7",
      ipHashSecret: SECRET,
    });
    expect(ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("consume_public_attempt", {
      p_check_kind: "web_payment",
      p_booking_key: `${HOTEL}:AB12`,
      p_ip_key: ipCounterKey(HOTEL, "203.0.113.7", SECRET),
      p_code_limit: WEB_PAYMENT_ATTEMPT_LIMITS.codeLimit,
      p_ip_limit: WEB_PAYMENT_ATTEMPT_LIMITS.ipLimit,
      p_window_seconds: WEB_PAYMENT_ATTEMPT_LIMITS.windowSeconds,
      p_now: null,
    });
  });

  it("con RPC en false (tope alcanzado) no permite", async () => {
    const { admin } = fakeAdmin({ data: false });
    expect(
      await consumeWebPaymentAttempt(admin, {
        hotelId: HOTEL,
        code: "AB12",
        ip: "203.0.113.7",
        ipHashSecret: SECRET,
      }),
    ).toBe(false);
  });

  it("ante error o excepción de la RPC corta sin llamar de más (fail-closed)", async () => {
    const conError = fakeAdmin({ error: { message: "boom" } });
    expect(
      await consumeWebPaymentAttempt(conError.admin, {
        hotelId: HOTEL,
        code: "AB12",
        ip: null,
        requireIp: false,
      }),
    ).toBe(false);

    const queTira = fakeAdmin({ throws: true });
    expect(
      await consumeWebPaymentAttempt(queTira.admin, {
        hotelId: HOTEL,
        code: "AB12",
        ip: null,
        requireIp: false,
      }),
    ).toBe(false);
  });

  it("sin secreto de hash y con IP presente corta sin llamar a la RPC", async () => {
    const { admin, rpc } = fakeAdmin({ data: true });
    expect(
      await consumeWebPaymentAttempt(admin, {
        hotelId: HOTEL,
        code: "AB12",
        ip: "203.0.113.7",
        ipHashSecret: "",
      }),
    ).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sin IP: con requireIp corta sin llamar; sin exigencia consume solo por código", async () => {
    const exigida = fakeAdmin({ data: true });
    expect(
      await consumeWebPaymentAttempt(exigida.admin, {
        hotelId: HOTEL,
        code: "AB12",
        ip: null,
        requireIp: true,
      }),
    ).toBe(false);
    expect(exigida.rpc).not.toHaveBeenCalled();

    const soloCodigo = fakeAdmin({ data: true });
    expect(
      await consumeWebPaymentAttempt(soloCodigo.admin, {
        hotelId: HOTEL,
        code: "AB12",
        ip: null,
        requireIp: false,
      }),
    ).toBe(true);
    expect(soloCodigo.rpc).toHaveBeenCalledWith(
      "consume_public_attempt",
      expect.objectContaining({ p_ip_key: null }),
    );
  });

  it("sin código no llama a la RPC", async () => {
    const { admin, rpc } = fakeAdmin({ data: true });
    expect(
      await consumeWebPaymentAttempt(admin, {
        hotelId: HOTEL,
        code: "  ",
        ip: null,
        requireIp: false,
      }),
    ).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});
