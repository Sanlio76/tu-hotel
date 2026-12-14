import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Cliente admin simulado: cuenta los avisos del día y guarda lo que se insertaría.
const inserted: Array<Record<string, unknown>> = [];
let todayCount = 0;
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ gte: async () => ({ count: todayCount }) }) }),
      insert: async (row: Record<string, unknown>) => {
        inserted.push(row);
        return { error: null };
      },
    }),
  }),
}));

const { POST } = await import("@/app/api/payments/mp/oauth/diagnostic/route");

const SECRET = "clave-ficticia-de-prueba";

function signed(dataId: string, requestId: string, ts = "1700000000", secret = SECRET) {
  const v1 = createHmac("sha256", secret).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest("hex");
  return `ts=${ts},v1=${v1}`;
}

function request(body: unknown, headers: Record<string, string> = {}, query = "?run=abc") {
  return new Request(`https://tuhotel.app/api/payments/mp/oauth/diagnostic${query}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof POST>[0];
}

describe("diagnóstico temporal del webhook OAuth (E.148 Fase 2b)", () => {
  beforeEach(() => {
    inserted.length = 0;
    todayCount = 0;
    process.env.MP_OAUTH_WEBHOOK_SECRET = SECRET;
  });
  afterEach(() => {
    delete process.env.MP_OAUTH_WEBHOOK_SECRET;
  });

  it("anota si la firma valida con la clave de la plataforma, sin guardar la firma ni la clave", async () => {
    const res = await POST(
      request(
        { type: "payment", action: "payment.created", user_id: 3916313395, live_mode: false, data: { id: "123" } },
        { "x-signature": signed("123", "req-1"), "x-request-id": "req-1" },
      ),
    );
    expect(res.status).toBe(200);
    expect(inserted).toHaveLength(1);
    const detail = inserted[0].detail as Record<string, unknown>;
    expect(detail).toMatchObject({
      run: "abc",
      type: "payment",
      seller_user_id: "3916313395",
      has_x_signature: true,
      signature_valid_with_platform_secret: true,
    });
    expect(JSON.stringify(inserted[0])).not.toContain(SECRET);
    expect(JSON.stringify(inserted[0])).not.toContain("v1=");
  });

  it("una firma hecha con otra clave da false", async () => {
    await POST(
      request({ type: "payment", data: { id: "9" } }, { "x-signature": signed("9", "r", "1", "otra"), "x-request-id": "r" }),
    );
    expect((inserted[0].detail as Record<string, unknown>).signature_valid_with_platform_secret).toBe(false);
  });

  it("sin clave configurada no valida (null) y lo dice", async () => {
    delete process.env.MP_OAUTH_WEBHOOK_SECRET;
    await POST(request({ type: "payment", data: { id: "9" } }, { "x-signature": signed("9", "r") }));
    expect(inserted[0].detail).toMatchObject({ platform_secret_configured: false, signature_valid_with_platform_secret: null });
  });

  it("con 20 avisos en el día deja de anotar, pero responde 200", async () => {
    todayCount = 20;
    const res = await POST(request({ type: "payment", data: { id: "1" } }));
    expect(res.status).toBe(200);
    expect(inserted).toHaveLength(0);
  });
});
