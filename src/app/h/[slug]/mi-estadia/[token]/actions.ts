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

/** Muestra una sola vez el código de cargo reemitido (0111); la base lo borra al leerlo. */
export async function revealStayPin(_prev: RevealState, formData: FormData): Promise<RevealState> {
  const token = String(formData.get("token") ?? "");
  if (!UUID_RE.test(token)) return { pin: null, done: true };
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("reveal_stay_pin", { p_token: token });
  if (error || typeof data !== "string" || !/^\d{6}$/.test(data)) return { pin: null, done: true };
  return { pin: data, done: true };
}
