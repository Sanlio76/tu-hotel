import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createPaymentPreference,
  verifyWebhookSignature,
  webhookSignatureManifest,
} from "@/lib/payments";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const fetchMock = vi.fn();

const input = {
  amountCents: 12345,
  description: "Reserva RG-000001",
  externalReference: "RG-000001",
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createPaymentPreference", () => {
  it("usa el checkout de producción cuando no es sandbox", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "pref-1",
        init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1",
        sandbox_init_point: "https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1",
      }),
    );

    const result = await createPaymentPreference(input, "token", false);

    expect(result.id).toBe("pref-1");
    expect(new URL(result.initPoint).host).toBe("www.mercadopago.com.ar");
  });

  it("usa el checkout de sandbox cuando la cuenta es sandbox", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "pref-2",
        init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-2",
        sandbox_init_point: "https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-2",
      }),
    );

    const result = await createPaymentPreference(input, "token", true);

    expect(new URL(result.initPoint).host).toBe("sandbox.mercadopago.com.ar");
  });

  it("cae a init_point si sandbox no trae sandbox_init_point", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "pref-3",
        init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-3",
      }),
    );

    const result = await createPaymentPreference(input, "token", true);

    expect(new URL(result.initPoint).host).toBe("www.mercadopago.com.ar");
  });

  it("envía el monto en pesos y la referencia externa", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: "pref-4", init_point: "https://mp.test/x" }));

    await createPaymentPreference(input, "token", false);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      items: Array<{ unit_price: number; currency_id: string }>;
      external_reference: string;
    };
    expect(body.items[0].unit_price).toBe(123.45);
    expect(body.items[0].currency_id).toBe("ARS");
    expect(body.external_reference).toBe("RG-000001");
  });

  it("lanza un error con el detalle si Mercado Pago rechaza", async () => {
    fetchMock.mockResolvedValue(new Response("invalid token", { status: 401 }));

    await expect(createPaymentPreference(input, "token", false)).rejects.toThrow(
      /Mercado Pago falló \(401\)/,
    );
  });
});

describe("verifyWebhookSignature", () => {
  const secret = "clave-secreta";
  const dataId = "123456789";
  const requestId = "req-abc";
  const ts = "1700000000";

  function sign(timestamp = ts, id = dataId, req = requestId): string {
    const manifest = webhookSignatureManifest({
      dataId: id,
      requestId: req,
      ts: timestamp,
    });
    const v1 = createHmac("sha256", secret).update(manifest).digest("hex");
    return `ts=${timestamp},v1=${v1}`;
  }

  it("arma el manifiesto con el formato de Mercado Pago", () => {
    expect(
      webhookSignatureManifest({ dataId, requestId, ts }),
    ).toBe(`id:${dataId};request-id:${requestId};ts:${ts};`);
  });

  it("acepta una firma válida", async () => {
    await expect(
      verifyWebhookSignature({
        secret,
        xSignature: sign(),
        xRequestId: requestId,
        dataId,
      }),
    ).resolves.toBe(true);
  });

  it("rechaza una firma válida para otro pago", async () => {
    await expect(
      verifyWebhookSignature({
        secret,
        xSignature: sign(ts, "999"),
        xRequestId: requestId,
        dataId,
      }),
    ).resolves.toBe(false);
  });

  it("rechaza una firma con otra clave", async () => {
    const other = createHmac("sha256", "otra-clave")
      .update(webhookSignatureManifest({ dataId, requestId, ts }))
      .digest("hex");

    await expect(
      verifyWebhookSignature({
        secret,
        xSignature: `ts=${ts},v1=${other}`,
        xRequestId: requestId,
        dataId,
      }),
    ).resolves.toBe(false);
  });

  it("rechaza headers incompletos o sin clave", async () => {
    await expect(
      verifyWebhookSignature({
        secret,
        xSignature: null,
        xRequestId: requestId,
        dataId,
      }),
    ).resolves.toBe(false);

    await expect(
      verifyWebhookSignature({
        secret: "",
        xSignature: sign(),
        xRequestId: requestId,
        dataId,
      }),
    ).resolves.toBe(false);

    await expect(
      verifyWebhookSignature({
        secret,
        xSignature: "v1=abc",
        xRequestId: requestId,
        dataId,
      }),
    ).resolves.toBe(false);
  });
});
