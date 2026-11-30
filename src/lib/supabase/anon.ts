import { createClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";

/**
 * Cliente anónimo para las páginas públicas. No usa cookies de sesión: siempre
 * consulta como rol `anon`, de modo que el sitio público se lee igual tenga o no
 * sesión el visitante (y solo ve hoteles publicados).
 */
export function createAnonClient(forwardHeaders?: Record<string, string>) {
  const env = publicEnv();
  return createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: forwardHeaders ?? {} },
    },
  );
}
