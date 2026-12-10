type CreatePreferenceInput = {
  /** Monto en centavos (entero, como se guarda en la base). */
  amountCents: number;
  description: string;
  /** Referencia externa para conciliar (p. ej. código de reserva). */
  externalReference: string;
  notificationUrl?: string;
  successUrl?: string;
  pendingUrl?: string;
  failureUrl?: string;
};

/** Manifiesto que firma Mercado Pago para cada notificación. */
export function webhookSignatureManifest(input: {
  dataId: string;
  requestId: string | null;
  ts: string;
}): string {
  return `id:${input.dataId};request-id:${input.requestId ?? ""};ts:${input.ts};`;
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifica la firma `x-signature` del webhook de Mercado Pago.
 * Formato del header: `ts=<timestamp>,v1=<hmac-sha256 hex>`.
 * Devuelve `false` si falta la clave, la firma o algún dato del manifiesto.
 */
export async function verifyWebhookSignature(input: {
  secret: string;
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
}): Promise<boolean> {
  if (!input.secret || !input.xSignature || !input.dataId) return false;

  const parts = new Map<string, string>();
  for (const chunk of input.xSignature.split(",")) {
    const index = chunk.indexOf("=");
    if (index <= 0) continue;
    parts.set(chunk.slice(0, index).trim(), chunk.slice(index + 1).trim());
  }

  const ts = parts.get("ts");
  const v1 = parts.get("v1");
  if (!ts || !v1) return false;

  const manifest = webhookSignatureManifest({
    dataId: input.dataId,
    requestId: input.xRequestId,
    ts,
  });

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(input.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(manifest),
  );
  const hex = Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return safeEqualHex(hex, v1.toLowerCase());
}

/**
 * Crea una preferencia de pago en Mercado Pago (Checkout Pro) con el token de
 * acceso del hotel. El entorno (sandbox/producción) lo determina el propio
 * token, no un parámetro.
 */
export async function createPaymentPreference(
  input: CreatePreferenceInput,
  accessToken: string,
  sandbox = false,
): Promise<{ id: string; initPoint: string }> {
  const unitPrice = Number((input.amountCents / 100).toFixed(2));

  const response = await fetch(
    "https://api.mercadopago.com/checkout/preferences",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items: [
          {
            title: input.description,
            quantity: 1,
            unit_price: unitPrice,
            currency_id: "ARS",
          },
        ],
        external_reference: input.externalReference,
        notification_url: input.notificationUrl,
        back_urls: {
          success: input.successUrl,
          pending: input.pendingUrl,
          failure: input.failureUrl,
        },
        auto_return: "approved",
      }),
    },
  );

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Mercado Pago falló (${response.status}): ${detail}`);
  }

  const data = (await response.json()) as {
    id: string;
    init_point: string;
    sandbox_init_point?: string;
  };
  const initPoint = sandbox && data.sandbox_init_point ? data.sandbox_init_point : data.init_point;
  return { id: data.id, initPoint };
}
