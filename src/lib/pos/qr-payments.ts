import type { SupabaseClient } from "@supabase/supabase-js";

import { createPaymentPreference } from "@/lib/payments";

export type PosMpAccount = {
  accessToken: string;
  webhookSecret: string | null;
  sandbox: boolean;
  /** true si la cuenta es propia del punto (concesión); false si es la del hotel. */
  fromPoint: boolean;
};

type SecretsRow = {
  access_token?: string | null;
  webhook_secret?: string | null;
  sandbox?: boolean | null;
  enabled?: boolean | null;
};

function firstRow(data: unknown): SecretsRow | null {
  if (Array.isArray(data)) return (data[0] as SecretsRow) ?? null;
  return (data as SecretsRow) ?? null;
}

/**
 * Cuenta de Mercado Pago para cobrar un QR de este punto: la propia del
 * punto si está cargada y activa (concesión); si no, la del hotel.
 * Los secretos se leen con cliente service_role (RPCs solo-servidor).
 */
export async function resolvePosMpAccount(
  admin: SupabaseClient,
  pointId: string,
  hotelId: string,
): Promise<PosMpAccount | null> {
  const { data: pointData } = await admin.rpc("pos_payment_account_secrets", {
    p_point_id: pointId,
  });
  const point = firstRow(pointData);
  if (point?.access_token && point.enabled) {
    return {
      accessToken: point.access_token,
      webhookSecret: point.webhook_secret ?? null,
      sandbox: point.sandbox ?? true,
      fromPoint: true,
    };
  }

  const { data: accountRow } = await admin
    .from("hotel_payment_accounts")
    .select("enabled, sandbox")
    .eq("hotel_id", hotelId)
    .maybeSingle();
  if (!accountRow?.enabled) return null;

  const { data: hotelData } = await admin.rpc("payment_account_secrets", {
    p_hotel_id: hotelId,
  });
  const hotelAccount = firstRow(hotelData);
  if (hotelAccount?.access_token) {
    return {
      accessToken: hotelAccount.access_token,
      webhookSecret: hotelAccount.webhook_secret ?? null,
      sandbox: accountRow.sandbox ?? true,
      fromPoint: false,
    };
  }

  return null;
}

/** Crea la preferencia de Checkout Pro cuyo link se convierte en el QR dinámico. */
export async function createPosQrPreference(
  account: PosMpAccount,
  input: {
    saleId: string;
    totalCents: number;
    pointName: string;
    origin: string;
    hotelId: string;
  },
): Promise<{ id: string; initPoint: string }> {
  const ticketPath = `/dashboard/${input.hotelId}/comercio/ticket/${input.saleId}`;
  return createPaymentPreference(
    {
      amountCents: input.totalCents,
      description: `Venta en ${input.pointName}`,
      externalReference: `pos:${input.saleId}`,
      notificationUrl: `${input.origin}/api/pos/payments/webhook?sale=${input.saleId}`,
      successUrl: `${input.origin}${ticketPath}?ok=1`,
      pendingUrl: `${input.origin}${ticketPath}`,
      failureUrl: `${input.origin}${ticketPath}?error=${encodeURIComponent("El pago con QR no se completó")}`,
    },
    account.accessToken,
    account.sandbox,
  );
}
