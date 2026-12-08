import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

/** Nombre normalizado de la cabecera de confianza configurada por entorno. */
export function trustedIpHeaderName(
  value: string | null | undefined = process.env.TRUSTED_IP_HEADER,
): string | null {
  const name = value?.trim().toLowerCase();
  return name || null;
}

/** Cabecera con la firma HMAC de la IP; la fija la plataforma en el borde. */
export function trustedIpSignatureHeaderName(
  value: string | null | undefined = process.env.TRUSTED_IP_HMAC_HEADER,
): string {
  const name = value?.trim().toLowerCase();
  return name || "x-trusted-ip-signature";
}

/** Secreto compartido con el borde para firmar la IP. `null` = sin firma. */
export function trustedIpHmacSecret(
  value: string | null | undefined = process.env.TRUSTED_IP_HMAC_SECRET,
): string | null {
  const secret = value?.trim();
  return secret || null;
}

/** En producción se puede exigir la IP verificada (fail-closed). */
export function trustedIpRequired(
  value: string | null | undefined = process.env.TRUSTED_IP_REQUIRED,
): boolean {
  return value?.trim().toLowerCase() === "true";
}

/**
 * Verifica que la IP esté firmada por la plataforma con HMAC-SHA256 (hex).
 * Si no hay secreto o firma, devuelve `false`: sin plataforma no hay confianza.
 */
export function verifyTrustedIpSignature(
  ip: string | null | undefined,
  signature: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (!ip || !signature || !secret) return false;

  const provided = signature.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(provided)) return false;

  const expected = createHmac("sha256", secret).update(ip).digest("hex");
  const a = Buffer.from(provided, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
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
