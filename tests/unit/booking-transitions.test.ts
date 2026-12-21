import { beforeEach, describe, expect, it, vi } from "vitest";

// Núcleo compartido de check-out: firma nueva atómica (0152) y fallback a la
// firma anterior si la migración todavía no está aplicada (PGRST202).
const HOTEL = "7e4570a2-c6b2-483f-87eb-6e2305e337b0";
const BOOKING = "99999999-9999-4999-8999-999999999999";

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  updateError: null as { message: string } | null,
  updateCalls: [] as Array<{ table: string; values: Record<string, unknown>; filters: string[] }>,
  auditInserts: [] as Array<Record<string, unknown>>,
}));

function eqChain(table: string, values: Record<string, unknown>) {
  const entry = { table, values, filters: [] as string[] };
  let recorded = false;
  const result = { error: h.updateError };
  const chain: Record<string, unknown> = {
    eq: (col: string, val: string) => {
      if (!recorded) {
        h.updateCalls.push(entry);
        recorded = true;
      }
      entry.filters.push(`${col}=${val}`);
      return chain;
    },
    then: (resolve: (v: unknown) => void) => resolve(result),
  };
  return chain;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: h.rpc,
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) =>
      table === "bookings"
        ? { update: (values: Record<string, unknown>) => eqChain(table, values) }
        : {
            insert: async (row: Record<string, unknown>) => {
              h.auditInserts.push(row);
              return { error: null };
            },
          },
  }),
}));
vi.mock("@/lib/register-payment", () => ({ registerPaymentForBooking: vi.fn() }));

const { performCheckOut } = await import("@/lib/booking-transitions");

beforeEach(() => {
  vi.clearAllMocks();
  h.updateError = null;
  h.updateCalls.length = 0;
  h.auditInserts.length = 0;
});

describe("performCheckOut (núcleo compartido)", () => {
  it("con la migración aplicada: una sola llamada con comprobante y sin tocar admin", async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });

    const result = await performCheckOut({
      hotelId: HOTEL,
      bookingId: BOOKING,
      balanceReason: "paga mañana",
      invoiceNumber: "B 0003-00001234",
    });

    expect(result).toEqual({ ok: true });
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith("check_out_booking", {
      p_booking_id: BOOKING,
      p_balance_reason: "paga mañana",
      p_invoice_number: "B 0003-00001234",
    });
    expect(h.updateCalls).toHaveLength(0);
  });

  it("sin motivo ni comprobante: pasan null en ambos parámetros", async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });

    await performCheckOut({ hotelId: HOTEL, bookingId: BOOKING, balanceReason: "  ", invoiceNumber: "" });

    expect(h.rpc).toHaveBeenCalledWith("check_out_booking", {
      p_booking_id: BOOKING,
      p_balance_reason: null,
      p_invoice_number: null,
    });
  });

  it("error de saldo de la RPC: pasa tal cual y no hay fallback ni admin", async () => {
    h.rpc.mockResolvedValue({
      data: null,
      error: { code: "23514", message: "Queda un saldo pendiente. Escribí el motivo..." },
    });

    const result = await performCheckOut({
      hotelId: HOTEL,
      bookingId: BOOKING,
      balanceReason: "",
      invoiceNumber: "B 0003-00001234",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Queda un saldo pendiente");
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.updateCalls).toHaveLength(0);
  });

  it("antes de la migración (PGRST202): cae a la firma anterior y guarda el comprobante acotado por hotel", async () => {
    h.rpc
      .mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST202", message: "Could not find the function public.check_out_booking(p_booking_id, p_balance_reason, p_invoice_number)" },
      })
      .mockResolvedValueOnce({ data: null, error: null });

    const result = await performCheckOut({
      hotelId: HOTEL,
      bookingId: BOOKING,
      balanceReason: "paga mañana",
      invoiceNumber: "B 0003-00001234",
    });

    expect(result).toEqual({ ok: true });
    expect(h.rpc).toHaveBeenNthCalledWith(2, "check_out_booking", {
      p_booking_id: BOOKING,
      p_balance_reason: "paga mañana",
    });
    expect(h.updateCalls).toEqual([
      {
        table: "bookings",
        values: { invoice_number: "B 0003-00001234" },
        filters: [`id=${BOOKING}`, `hotel_id=${HOTEL}`],
      },
    ]);
    expect(h.auditInserts[0]).toMatchObject({ action: "booking.invoice_number", hotel_id: HOTEL });
  });

  it("fallback con error al guardar el comprobante: el check-out quedó, pero se avisa", async () => {
    h.rpc
      .mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "p_invoice_number" } })
      .mockResolvedValueOnce({ data: null, error: null });
    h.updateError = { message: "violó un constraint" };

    const result = await performCheckOut({
      hotelId: HOTEL,
      bookingId: BOOKING,
      balanceReason: "",
      invoiceNumber: "B 0003-00001234",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("comprobante no se guardó");
  });
});
