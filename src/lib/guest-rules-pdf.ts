/**
 * Metadatos del PDF de reglas del hotel en «Mi estadía» (Paquete 24, Paso 1b).
 * Se guardan en `hotels.settings` como `guest_rules_pdf_es` / `guest_rules_pdf_en`:
 * `{ url, path, name, size, updated_at }`. El archivo vive en el bucket público
 * `website`, carpeta `{hotelId}/reglas/`.
 */

export type GuestRulesPdf = {
  url: string;
  path: string;
  name: string;
  size: number;
  updated_at: string;
};

const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Valida la forma mínima para mostrar/descargar; cualquier otra cosa se ignora. */
export function parseGuestRulesPdf(value: unknown): GuestRulesPdf | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  const url = typeof o.url === "string" ? o.url.trim() : "";
  const path = typeof o.path === "string" ? o.path.trim() : "";
  const name = typeof o.name === "string" ? o.name.trim() : "";
  const updatedAt = typeof o.updated_at === "string" ? o.updated_at.trim() : "";
  const size = typeof o.size === "number" ? o.size : NaN;

  if (!url.startsWith("https://") || url.length > 2048) return null;
  if (!path || path.includes("..") || path.length > 500) return null;
  if (!name || name.length > 200) return null;
  if (!Number.isFinite(size) || size <= 0 || size > MAX_PDF_BYTES) return null;
  if (!updatedAt || Number.isNaN(Date.parse(updatedAt))) return null;

  return { url, path, name, size: Math.round(size), updated_at: updatedAt };
}

/** Tamaño legible para el botón de descarga del portal. */
export function formatPdfSize(bytes: number, lang: "es" | "en"): string {
  const locale = lang === "en" ? "en-US" : "es-AR";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} KB`;
  }
  return `${(bytes / (1024 * 1024)).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
}
