import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { AppError } from "@/lib/errors";
import { publicEnv } from "@/lib/env";

/**
 * Cliente con clave de servicio. SOLO servidor.
 * Se usa para tareas administrativas puntuales (alta de usuarios, seeds).
 * Nunca debe importarse desde un componente de cliente.
 */
export function createAdminClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    throw new AppError(
      "CONFIG",
      "Falta SUPABASE_SERVICE_ROLE_KEY en el entorno del servidor.",
    );
  }

  const env = publicEnv();

  return createSupabaseClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}
