import { beforeEach, describe, expect, it, vi } from "vitest";

// Seguridad de `initiateWebPayment`: resuelve el hotel desde el slug, busca la
// reserva por hotel + código y exige el `checkin_token`. No hallada, de otro
// hotel o con token inválido devuelven el mismo mensaje y no llaman a Mercado
// Pago. El builder falso aplica de verdad los filtros `eq` contra filas
// sembradas (mismo código en A y B, cuentas MP distintas).
const HOTEL_A = "11111111-1111-4111-8111-111111111111";
const HOTEL_B = "22222222-2222-4222-8222-222222222222";
const TOKEN_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TOKEN_OTRO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CODE = "RG-000100";
const GENERIC = "No encontramos esa reserva para este hotel.";
const INIT_POINT = "https://www.mercadopago.test/checkout/pref-1";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => {
  const state = {
    bookingError: false,
    consumeAllowed: true,
    hotels: [
      { id: "11111111-1111-4111-8111-111111111111", slug: "hotel-a", status: "active", published: true },
      { id: "22222222-2222-4222-8222-222222222222", slug: "hotel-b", status: "active", published: true },
    ] as Row[],
    bookings: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        hotel_id: "11111111-1111-4111-8111-111111111111",
        code: "RG-000100",
        total_cents: 100000,
        deposit_cents: 40000,
        status: "pending",
        checkin_token: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      },
      {
        id: "44444444-4444-4444-8444-444444444444",
        hotel_id: "22222222-2222-4222-8222-222222222222",
        code: "RG-000100",
        total_cents: 200000,
        deposit_cents: 90000,
        status: "pending",
        checkin_token: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      },
    ] as Row[],
    accounts: [
      {
        hotel_id: "11111111-1111-4111-8111-111111111111",
        enabled: true,
        sandbox: false,
        connection: "oauth",
        reconnect_reason: null,
      },
      {
        hotel_id: "22222222-2222-4222-8222-222222222222",
        enabled: true,
        sandbox: true,
        connection: "oauth",
        reconnect_reason: null,
      },
    ] as Row[],
    secrets: {
      "11111111-1111-4111-8111-111111111111": "token-A",
      "22222222-2222-4222-8222-222222222222": "token-B",
    } as Record<string, string>,
  };

  function builder(table: string) {
    const filters: Array<[string, unknown]> = [];
    const b: Record<string, unknown> = {
      select: () => b,
      eq: (key: string, value: unknown) => {
        filters.push([key, value]);
        return b;
      },
      maybeSingle: async () => {
        if (table === "bookings" && state.bookingError) {
          return { data: null, error: { message: "multiple rows" } };
        }
        const rows = (
          table === "hotels" ? state.hotels : table === "bookings" ? state.bookings : state.accounts
        ).filter((row) => filters.every(([key, value]) => row[key] === value));
        if (rows.length > 1) return { data: null, error: { message: "multiple rows" } };
        return { data: rows[0] ?? null, error: null };
      },
    };
    return b;
  }

  const admin = {
    from: (table: string) => builder(table),
    rpc: async (fn: string, args: { p_hotel_id?: string }) => {
      if (fn === "consume_public_attempt") {
        return { data: state.consumeAllowed, error: null };
      }
      if (fn === "payment_account_secrets") {
        const token = args.p_hotel_id ? state.secrets[args.p_hotel_id] : undefined;
        return { data: token ? [{ access_token: token }] : [], error: null };
      }
      return { data: null, error: null };
    },
  };

  return {
    state,
    admin,
    createPaymentPreference: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    }),
  };
});

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: () => ({}) }));
vi.mock("@/lib/payments", () => ({ createPaymentPreference: h.createPaymentPreference }));
vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/client-ip", () => ({
  getClientIp: async () => ({ ip: "203.0.113.10", signature: null }),
}));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "tuhotel.test" }),
}));

const { initiateWebPayment } = await import("@/app/h/[slug]/actions");

function formData(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.set("slug", "hotel-a");
  fd.set("code", CODE);
  fd.set("token", TOKEN_A);
  for (const [k, v] of Object.entries(extra)) {
    if (v === "") fd.delete(k);
    else fd.set(k, v);
  }
  return fd;
}

function genericRedirect(slug = "hotel-a"): string {
  return `REDIRECT:/h/${slug}/reservar?error=${encodeURIComponent(GENERIC)}`;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.state.bookingError = false;
  h.state.consumeAllowed = true;
  process.env.PAYMENTS_ENABLED = "true";
  process.env.IP_HASH_SECRET = "secreto-ficticio-de-test";
  h.redirect.mockImplementation((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  });
  h.createPaymentPreference.mockResolvedValue({
    id: "pref-1",
    initPoint: INIT_POINT,
  });
});

describe("initiateWebPayment: hotel + código + token", () => {
  it("flujo legítimo: mismo código en A y B, la página de A usa la cuenta de A", async () => {
    await expect(initiateWebPayment(formData())).rejects.toThrow(
      `REDIRECT:${INIT_POINT}`,
    );

    expect(h.createPaymentPreference).toHaveBeenCalledTimes(1);
    const [input, accessToken, sandbox] = h.createPaymentPreference.mock.calls[0] as [
      { amountCents: number; externalReference: string; notificationUrl?: string; successUrl?: string },
      string,
      boolean,
    ];
    expect(accessToken).toBe("token-A");
    expect(sandbox).toBe(false);
    expect(input.amountCents).toBe(40000);
    expect(input.externalReference).toBe(CODE);
    expect(input.notificationUrl).toContain(`hotel=${HOTEL_A}`);
    expect(input.successUrl).toContain(`/h/hotel-a/checkin/${TOKEN_A}`);
  });

  it("con el slug de B y su token usa la cuenta y la seña de B", async () => {
    await expect(
      initiateWebPayment(formData({ slug: "hotel-b", token: TOKEN_B })),
    ).rejects.toThrow(`REDIRECT:${INIT_POINT}`);

    const [input, accessToken, sandbox] = h.createPaymentPreference.mock.calls[0] as [
      { amountCents: number; notificationUrl?: string },
      string,
      boolean,
    ];
    expect(accessToken).toBe("token-B");
    expect(sandbox).toBe(true);
    expect(input.amountCents).toBe(90000);
    expect(input.notificationUrl).toContain(`hotel=${HOTEL_B}`);
  });

  it("código (y token) de B desde la página de A: genérico y cero llamadas a MP", async () => {
    await expect(
      initiateWebPayment(formData({ token: TOKEN_B })),
    ).rejects.toThrow(genericRedirect("hotel-a"));
    expect(h.createPaymentPreference).not.toHaveBeenCalled();
  });

  it("sin token: mismo genérico y cero llamadas a MP", async () => {
    await expect(initiateWebPayment(formData({ token: "" }))).rejects.toThrow(
      genericRedirect("hotel-a"),
    );
    expect(h.createPaymentPreference).not.toHaveBeenCalled();
  });

  it("token inválido o con formato inválido: mismo genérico, cero llamadas", async () => {
    await expect(
      initiateWebPayment(formData({ token: TOKEN_OTRO })),
    ).rejects.toThrow(genericRedirect("hotel-a"));
    await expect(
      initiateWebPayment(formData({ token: "no-es-uuid" })),
    ).rejects.toThrow(genericRedirect("hotel-a"));
    expect(h.createPaymentPreference).not.toHaveBeenCalled();
  });

  it("código inexistente en el hotel: mismo genérico, cero llamadas", async () => {
    await expect(
      initiateWebPayment(formData({ code: "RG-999999" })),
    ).rejects.toThrow(genericRedirect("hotel-a"));
    expect(h.createPaymentPreference).not.toHaveBeenCalled();
  });

  it("error de maybeSingle en la búsqueda: genérico y cero llamadas", async () => {
    h.state.bookingError = true;
    await expect(initiateWebPayment(formData())).rejects.toThrow(
      genericRedirect("hotel-a"),
    );
    expect(h.createPaymentPreference).not.toHaveBeenCalled();
  });

  it("contador de intentos bloqueado: mismo genérico y cero llamadas a MP", async () => {
    h.state.consumeAllowed = false;
    await expect(initiateWebPayment(formData())).rejects.toThrow(
      genericRedirect("hotel-a"),
    );
    expect(h.createPaymentPreference).not.toHaveBeenCalled();
  });

  it("sin el kill-switch la acción sigue apagada antes de buscar", async () => {
    process.env.PAYMENTS_ENABLED = "false";
    await expect(initiateWebPayment(formData())).rejects.toThrow(
      `REDIRECT:/h/hotel-a/reservar?error=${encodeURIComponent("Los pagos online no están disponibles todavía.")}`,
    );
    expect(h.createPaymentPreference).not.toHaveBeenCalled();
  });
});
