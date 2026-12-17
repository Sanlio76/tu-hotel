"use server";

import { createAnonClient } from "@/lib/supabase/anon";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RevealState = { pin: string | null; done: boolean };

export type CompanionItem = {
  id: string;
  label: string | null;
  token: string;
  expires_at: string;
  created_at: string;
};

/** Crea un enlace de acompañante desde el token del titular (Paquete 26, M6). */
export async function createPortalCompanion(
  token: string,
  label: string | null,
): Promise<{ companion?: CompanionItem; error?: string }> {
  if (!UUID_RE.test(token)) return { error: "Token inválido." };
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("create_portal_companion", {
    p_titular_token: token,
    p_label: label,
  });
  if (error) return { error: error.message };
  const c = data as CompanionItem;
  return {
    companion: {
      id: c.id,
      label: c.label,
      token: c.token,
      expires_at: c.expires_at,
      created_at: c.created_at,
    },
  };
}

/** Revoca un enlace de acompañante propio. */
export async function revokePortalCompanion(
  token: string,
  companionId: string,
): Promise<{ error?: string }> {
  if (!UUID_RE.test(token) || !UUID_RE.test(companionId)) return { error: "Datos inválidos." };
  const supabase = createAnonClient();
  const { error } = await supabase.rpc("revoke_portal_companion", {
    p_titular_token: token,
    p_companion_id: companionId,
  });
  if (error) return { error: error.message };
  return {};
}

export type OneTimeCodeItem = {
  id: string;
  companion_id: string | null;
  companion_label: string | null;
  max_amount_cents: number | null;
  currency: string;
  expires_at: string;
  created_at: string;
};

export type CreatedOneTimeCode = {
  id: string;
  code: string;
  expires_at: string;
  max_amount_cents: number | null;
  currency: string;
  companion_id: string | null;
};

/** Crea un código de un solo uso para autorizar un pedido (Paquete 26, M7). */
export async function createOneTimeChargeCode(
  token: string,
  companionId: string | null,
): Promise<{ created?: CreatedOneTimeCode; error?: string }> {
  if (!UUID_RE.test(token)) return { error: "Token inválido." };
  if (companionId !== null && !UUID_RE.test(companionId)) return { error: "Datos inválidos." };
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("create_one_time_charge_code", {
    p_titular_token: token,
    p_companion_id: companionId,
  });
  if (error) return { error: error.message };
  const c = data as CreatedOneTimeCode;
  if (!/^\d{4}$/.test(c.code ?? "")) return { error: "No se pudo crear el código." };
  return { created: c };
}

/** Anula un código de un solo uso propio todavía sin usar. */
export async function revokeOneTimeChargeCode(
  token: string,
  codeId: string,
): Promise<{ error?: string }> {
  if (!UUID_RE.test(token) || !UUID_RE.test(codeId)) return { error: "Datos inválidos." };
  const supabase = createAnonClient();
  const { error } = await supabase.rpc("revoke_one_time_charge_code", {
    p_titular_token: token,
    p_code_id: codeId,
  });
  if (error) return { error: error.message };
  return {};
}

export type RenewState = { pin: string | null; error: string | null; done: boolean };

/**
 * Renueva el código de cargo desde el portal (0146): genera uno nuevo (el
 * anterior deja de funcionar) y lo devuelve para mostrarlo una sola vez.
 */
export async function renewStayPin(_prev: RenewState, formData: FormData): Promise<RenewState> {
  const token = String(formData.get("token") ?? "");
  if (!UUID_RE.test(token)) return { pin: null, error: "Token inválido.", done: false };
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("guest_renew_charge_pin", { p_token: token });
  if (error) return { pin: null, error: error.message, done: false };
  if (typeof data !== "string" || !/^\d{6}$/.test(data))
    return { pin: null, error: "No se pudo renovar el código. Pedilo en recepción.", done: false };
  return { pin: data, error: null, done: true };
}

/** Muestra una sola vez el código de cargo reemitido (0111); la base lo borra al leerlo. */
export async function revealStayPin(_prev: RevealState, formData: FormData): Promise<RevealState> {
  const token = String(formData.get("token") ?? "");
  if (!UUID_RE.test(token)) return { pin: null, done: true };
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("reveal_stay_pin", { p_token: token });
  if (error || typeof data !== "string" || !/^\d{6}$/.test(data)) return { pin: null, done: true };
  return { pin: data, done: true };
}
