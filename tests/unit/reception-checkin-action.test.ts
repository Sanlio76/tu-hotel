import { beforeEach, describe, expect, it, vi } from "vitest";

// Orden y mensajes del check-in con seña (Recepción): la seña se registra por
// `registerPaymentForBooking` ANTES de `check_in_booking`; si el pago es
// rechazado no hay check-in y el error vuelve como estado (useActionState).
const HOTEL = "7e4570a2-c6b2-483f-87eb-6e2305e337b0";
const BOOKING = "99999999-9999-4999-8999-999999999999";

const h = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  registerPayment: vi.fn(),
  rpc: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/auth/session", () => ({ requirePermission: h.requirePermission }));
vi.mock("@/lib/register-payment", () => ({ registerPaymentForBooking: h.registerPayment }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: h.rpc }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));

const { checkIn, checkInAction } = await import(
  "@/app/(app)/dashboard/[hotelId]/reception/actions"
);

function formData(extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.set("hotelId", HOTEL);
  fd.set("bookingId", BOOKING);
  fd.set("bookingCode", "QA-1");
  fd.set("tab", "llegadas");
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.requirePermission.mockResolvedValue({});
  h.registerPayment.mockResolvedValue({ ok: true, balanceCents: 70000 });
  h.rpc.mockResolvedValue({ data: "123456", error: null });
  h.redirect.mockImplementation((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  });
});

describe("check-in con seña por RPC (escritorio, error en línea)", () => {
  it("registra la seña primero y después hace el check-in, redirigiendo con el PIN", async () => {
    await expect(
      checkInAction({ error: null }, formData({ amountPesos: "300", method: "cash" })),
    ).rejects.toThrow(/REDIRECT:.*ok=Check-in\+registrado.*pin=123456/);
    expect(h.registerPayment).toHaveBeenCalledWith({
      hotelId: HOTEL,
      bookingId: BOOKING,
      amountCents: 30000,
      method: "cash",
    });
    expect(h.rpc).toHaveBeenCalledWith("check_in_booking", { p_booking_id: BOOKING });
    expect(h.registerPayment.mock.invocationCallOrder[0]).toBeLessThan(
      h.rpc.mock.invocationCallOrder[0],
    );
  });

  it("si la RPC rechaza el pago, no hay check-in y el error vuelve como estado", async () => {
    h.registerPayment.mockResolvedValue({
      ok: false,
      message: "El importe supera el saldo pendiente de la reserva",
    });
    const result = await checkInAction(
      { error: null },
      formData({ amountPesos: "99999", method: "cash" }),
    );
    expect(result).toEqual({ error: "El importe supera el saldo pendiente de la reserva" });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("si el pago entró y el check-in falla, el mensaje dice que la seña quedó registrada", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "La reserva ya está en casa" } });
    const result = await checkInAction(
      { error: null },
      formData({ amountPesos: "300", method: "transfer" }),
    );
    expect(result.error).toContain("La seña quedó registrada");
    expect(result.error).toContain("sin volver a cargarla");
    expect(result.error).toContain("La reserva ya está en casa");
    expect(h.registerPayment).toHaveBeenCalledTimes(1);
  });

  it("sin seña no llama al registro de pagos y hace el check-in directo", async () => {
    await expect(
      checkInAction({ error: null }, formData({ amountPesos: "" })),
    ).rejects.toThrow(/REDIRECT:.*ok=Check-in\+registrado/);
    expect(h.registerPayment).not.toHaveBeenCalled();
    expect(h.rpc).toHaveBeenCalledWith("check_in_booking", { p_booking_id: BOOKING });
  });
});

describe("check-in clásico (móvil, redirect)", () => {
  it("pago rechazado: no hay check-in y el error va por redirect", async () => {
    h.registerPayment.mockResolvedValue({
      ok: false,
      message: "El importe supera el saldo pendiente de la reserva",
    });
    await expect(checkIn(formData({ amountPesos: "99999" }))).rejects.toThrow(
      /\/reception\?error=El%20importe%20supera/,
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sin seña: check-in directo y redirect a la pestaña", async () => {
    await expect(checkIn(formData())).rejects.toThrow(
      /REDIRECT:.*\/reception\?ok=Check-in\+registrado&tab=llegadas&code=QA-1&pin=123456/,
    );
    expect(h.registerPayment).not.toHaveBeenCalled();
  });
});
