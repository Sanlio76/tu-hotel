import { isIP } from "node:net";

/** Nombre normalizado de la cabecera de confianza configurada por entorno. */
export function trustedIpHeaderName(
  value: string | null | undefined = process.env.TRUSTED_IP_HEADER,
): string | null {
  const name = value?.trim().toLowerCase();
  return name || null;
}

/**
 * Extrae la IP de la única cabecera que la plataforma fija (configurada por
 * entorno). `x-forwarded-for` y `x-real-ip` se ignoran: las puede inventar el
 * cliente. Si la cabecera falta o no contiene una IP válida, devuelve `null`.
 */
export function clientIpFromHeaders(
  h: Headers,
  headerName?: string | null,
): string | null {
  const name = trustedIpHeaderName(headerName);
  if (!name) return null;

  const raw = h.get(name);
  if (!raw) return null;

  // Sin listas, espacios ni delimitadores: una sola IP literal.
  const value = raw.trim().slice(0, 64);
  if (!value || /[\s,;]/.test(value)) return null;

  return isIP(value) ? value.toLowerCase() : null;
}
