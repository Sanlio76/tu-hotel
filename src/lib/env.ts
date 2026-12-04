import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .url("NEXT_PUBLIC_SUPABASE_URL debe ser una URL válida"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .min(20, "NEXT_PUBLIC_SUPABASE_ANON_KEY parece incompleta"),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

let cached: PublicEnv | null = null;

/**
 * Configuración pública de Supabase. Se valida al usarla, no al importar,
 * para que el build funcione sin secretos.
 */
export function publicEnv(): PublicEnv {
  if (cached) return cached;

  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!parsed.success) {
    throw new Error(
      "Falta configuración de Supabase. Copiá .env.example a .env.local y completá los valores.",
    );
  }

  cached = parsed.data;
  return cached;
}

export function isSupabaseConfigured(): boolean {
  return publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  }).success;
}

export const appEnv = (process.env.APP_ENV ?? "development") as
  | "development"
  | "staging"
  | "production";

export type AiProvider = "mock" | "none";

/**
 * Interruptor del asistente del sitio.
 *
 * - `AI_ENABLED=true` lo enciende y `false` lo apaga en cualquier entorno.
 * - Sin definir: activo en desarrollo y en staging, apagado en la build de
 *   producción. Así un despliegue real no expone el panel sin decisión previa.
 */
export function aiEnabled(): boolean {
  const flag = process.env.AI_ENABLED?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;

  if (process.env.NODE_ENV !== "production") return true;
  return (process.env.APP_ENV ?? "development") === "staging";
}

/**
 * Proveedor del asistente. Hoy solo existe `mock`: determinista, local y sin
 * red. Cualquier otro valor queda deshabilitado hasta integrarlo con
 * autorización, clave del lado servidor, límites y auditoría.
 */
export function aiProvider(): AiProvider {
  const provider = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (!provider || provider === "mock") return "mock";
  return "none";
}

/** El panel se muestra solo si hay interruptor y proveedor disponibles. */
export function aiAssistantReady(): boolean {
  return aiEnabled() && aiProvider() !== "none";
}
