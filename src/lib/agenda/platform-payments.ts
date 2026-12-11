import { createPaymentPreference } from "@/lib/payments";

/**
 * Cobro de la plataforma (cuenta Mercado Pago del titular de tuhotel),
 * SEPARADA de las cuentas de los hoteles. Las credenciales viven solo como
 * secrets del Worker (`PLATFORM_MP_ACCESS_TOKEN`,
 * `PLATFORM_MP_WEBHOOK_SECRET`): nunca en la base ni en el repo.
 */

export function platformMpAccessToken(): string | null {
  const token = process.env.PLATFORM_MP_ACCESS_TOKEN?.trim();
  return token ? token : null;
}

export function platformMpWebhookSecret(): string | null {
  const secret = process.env.PLATFORM_MP_WEBHOOK_SECRET?.trim();
  return secret ? secret : null;
}

/** El entorno sandbox lo marca el propio token de prueba de MP (TEST-...). */
export function platformMpIsSandbox(token: string): boolean {
  return token.startsWith("TEST-");
}

export type AgendaOrderSummary = {
  id: string;
  kind: "publication" | "featured";
  amountCents: number;
  featuredFrom: string | null;
  featuredTo: string | null;
  eventTitle: string;
};

/** Crea la preferencia de Checkout Pro para una orden y devuelve {id, initPoint}. */
export async function createAgendaOrderPreference(
  order: AgendaOrderSummary,
  origin: string,
): Promise<{ id: string; initPoint: string }> {
  const token = platformMpAccessToken();
  if (!token) {
    throw new Error(
      "Falta configurar la cuenta de cobro de la plataforma (PLATFORM_MP_ACCESS_TOKEN).",
    );
  }

  const description =
    order.kind === "publication"
      ? `Publicación de evento en Agenda: ${order.eventTitle}`
      : `Destacado en Agenda: ${order.eventTitle}`;

  return createPaymentPreference(
    {
      amountCents: order.amountCents,
      description,
      externalReference: order.id,
      notificationUrl: `${origin}/api/agenda/payments/webhook?order=${order.id}`,
      successUrl: `${origin}/editor/pagos?ok=${encodeURIComponent("Pago recibido")}`,
      pendingUrl: `${origin}/editor/pagos`,
      failureUrl: `${origin}/editor/pagos?error=${encodeURIComponent("El pago no se completó")}`,
    },
    token,
    platformMpIsSandbox(token),
  );
}
