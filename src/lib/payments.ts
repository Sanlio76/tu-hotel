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

type CreatePreferenceResult =
  | { simulated: true }
  | { simulated: false; id: string; initPoint: string };

/**
 * Crea una preferencia de pago en Mercado Pago (Checkout Pro).
 *
 * Mientras no haya `MERCADO_PAGO_ACCESS_TOKEN` y `PAYMENTS_ENABLED=true`, **simula**
 * (no contacta a Mercado Pago). La integración real requiere autorización y
 * credenciales (sandbox primero).
 */
export async function createPaymentPreference(
  input: CreatePreferenceInput,
): Promise<CreatePreferenceResult> {
  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  const enabled = process.env.PAYMENTS_ENABLED === "true";

  const unitPrice = Number((input.amountCents / 100).toFixed(2));

  if (!token || !enabled) {
    console.log(
      `[pago simulado] ${input.description} · ${unitPrice} ARS · ref ${input.externalReference}`,
    );
    return { simulated: true };
  }

  const response = await fetch(
    "https://api.mercadopago.com/checkout/preferences",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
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

  const data = (await response.json()) as { id: string; init_point: string };
  return { simulated: false, id: data.id, initPoint: data.init_point };
}
