"use server";

import { createAnonClient } from "@/lib/supabase/anon";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RevealState = { pin: string | null; done: boolean };

/** Muestra una sola vez el código de cargo reemitido (0111); la base lo borra al leerlo. */
export async function revealStayPin(_prev: RevealState, formData: FormData): Promise<RevealState> {
  const token = String(formData.get("token") ?? "");
  if (!UUID_RE.test(token)) return { pin: null, done: true };
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("reveal_stay_pin", { p_token: token });
  if (error || typeof data !== "string" || !/^\d{6}$/.test(data)) return { pin: null, done: true };
  return { pin: data, done: true };
}
