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

export type AiProvider = "mock" | "openai" | "none";

/** Modo efectivo que ve el editor: proveedor real configurado o motor local. */
export type AiMode = "mock" | "openai";

const AI_DEFAULT_MODEL = "gpt-4.1-mini";
const AI_DEFAULT_TIMEOUT_MS = 12_000;
const AI_DEFAULT_BASE_URL = "https://api.openai.com/v1";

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
 * Proveedor elegido. `mock` es el motor local determinista; `openai` es el
 * adaptador real, que solo se usa si además hay `AI_API_KEY` del lado servidor.
 * Cualquier otro valor queda deshabilitado para no adivinar configuraciones.
 */
export function aiProvider(): AiProvider {
  const provider = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (!provider || provider === "mock") return "mock";
  if (provider === "openai") return "openai";
  return "none";
}

/** Clave del proveedor real. Solo se lee en el servidor; nunca es pública. */
export function aiApiKey(): string | null {
  const key = process.env.AI_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function aiModel(): string {
  return process.env.AI_MODEL?.trim() || AI_DEFAULT_MODEL;
}

/** Tiempo máximo por pedido al proveedor, acotado entre 1 y 30 segundos. */
export function aiTimeoutMs(): number {
  const raw = Number.parseInt(process.env.AI_TIMEOUT_MS ?? "", 10);
  if (!Number.isFinite(raw)) return AI_DEFAULT_TIMEOUT_MS;
  return Math.min(30_000, Math.max(1_000, raw));
}

/** URL base del proveedor; permite gateways compatibles con OpenAI. */
export function aiBaseUrl(): string {
  const raw = process.env.AI_BASE_URL?.trim();
  return (raw || AI_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

/** Hay proveedor real utilizable solo con clave configurada. */
export function aiRealReady(): boolean {
  return aiProvider() === "openai" && aiApiKey() !== null;
}

/**
 * Modo que se informa a la interfaz. Sin clave, aunque `AI_PROVIDER=openai`,
 * el editor sigue funcionando con el motor local y lo muestra con claridad.
 */
export function aiAssistantMode(): AiMode {
  return aiRealReady() ? "openai" : "mock";
}

/** El panel se muestra si el interruptor está activo y el proveedor es válido. */
export function aiAssistantReady(): boolean {
  return aiEnabled() && aiProvider() !== "none";
}

/**
 * Export de PDF en reportes. `pdfkit` no corre en Cloudflare Workers, así que
 * ahí se pone `REPORT_PDF_ENABLED=false` y el reporte queda solo en CSV.
 */
export function reportPdfEnabled(): boolean {
  return process.env.REPORT_PDF_ENABLED?.trim().toLowerCase() !== "false";
}
