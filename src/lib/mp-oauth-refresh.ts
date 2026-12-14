import { refreshAccessToken, type MpOAuthConfig } from "@/lib/mp-oauth";

/** Se renuevan los permisos que vencen dentro de estos días (plan §3.4). */
export const REFRESH_WITHIN_DAYS = 30;

type RpcResult = { data: unknown; error: { message: string } | null };

/** Lo mínimo del cliente de Supabase con service role que usa la renovación. */
export type RefreshAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: unknown) => {
        is: (column: string, value: null) => {
          lt: (column: string, value: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
        };
      };
    };
  };
};

export type RefreshSummary = {
  checked: number;
  renewed: number;
  needsReconnect: number;
  retryLater: number;
};

/**
 * Renueva los permisos de Mercado Pago de los hoteles conectados que están por vencer (E.148,
 * Fase 4). Nunca registra ni devuelve tokens: el resumen son solo cantidades.
 * - Bien: guarda el par nuevo en una sola operación (`store_mp_refreshed_tokens`).
 * - Rechazo de Mercado Pago, credenciales de otro modo o permiso ya vencido: «Hay que reconectar»
 *   (`mark_mp_reconnect`); la web deja de ofrecer pagar online.
 * - Problema pasajero: se reintenta en la próxima corrida.
 */
export async function runMpTokenRefresh(input: {
  admin: RefreshAdmin;
  config: Pick<MpOAuthConfig, "clientId" | "clientSecret">;
  now?: Date;
  fetchImpl?: typeof fetch;
}): Promise<RefreshSummary> {
  const now = input.now ?? new Date();
  const limit = new Date(now.getTime() + REFRESH_WITHIN_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const summary: RefreshSummary = { checked: 0, renewed: 0, needsReconnect: 0, retryLater: 0 };

  const { data, error } = await input.admin
    .from("hotel_payment_accounts")
    .select("hotel_id, sandbox, token_expires_at")
    .eq("connection", "oauth")
    .is("reconnect_reason", null)
    .lt("token_expires_at", limit);
  if (error) throw new Error(`No se pudieron leer las cuentas conectadas: ${error.message}`);

  const accounts = (data ?? []) as Array<{ hotel_id: string; sandbox: boolean; token_expires_at: string }>;

  const markReconnect = async (hotelId: string, reason: string) => {
    await input.admin.rpc("mark_mp_reconnect", { p_hotel_id: hotelId, p_reason: reason });
    summary.needsReconnect++;
  };

  for (const account of accounts) {
    summary.checked++;
    const expired = new Date(account.token_expires_at).getTime() <= now.getTime();

    const { data: refreshData } = await input.admin.rpc("mp_oauth_refresh_token", { p_hotel_id: account.hotel_id });
    const refreshToken = typeof refreshData === "string" ? refreshData : "";
    if (!refreshToken) {
      await markReconnect(account.hotel_id, "Falta el permiso guardado para renovar");
      continue;
    }

    const result = await refreshAccessToken({
      config: input.config,
      refreshToken,
      sandbox: account.sandbox,
      fetchImpl: input.fetchImpl,
    });

    if (result.ok) {
      const { error: storeError } = await input.admin.rpc("store_mp_refreshed_tokens", {
        p_hotel_id: account.hotel_id,
        p_access_token: result.accessToken,
        p_refresh_token: result.refreshToken,
        p_expires_in: result.expiresIn,
      });
      if (storeError) {
        // Cada renovación anula el token anterior (Fase 2b): si no se pudo guardar, hay que reconectar.
        await markReconnect(account.hotel_id, "No se pudo guardar el permiso renovado");
      } else {
        summary.renewed++;
      }
      continue;
    }

    if (result.permanent || expired) {
      await markReconnect(account.hotel_id, expired && !result.permanent ? "El permiso venció" : result.reason);
    } else {
      summary.retryLater++;
    }
  }

  return summary;
}
