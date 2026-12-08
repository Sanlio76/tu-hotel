import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Validadores de IP sin `node:net` (que no existe en Cloudflare Workers), para
 * que el mismo código funcione en Node y en el borde.
 */
function isIPv4Literal(value: string): boolean {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  return parts.every(
    (part) =>
      /^\d{1,3}$/.test(part) &&
      Number(part) <= 255 &&
      (part === "0" || !part.startsWith("0")),
  );
}

function isIPv6Literal(value: string): boolean {
  const v = value.toLowerCase();
  if (!v.includes(":")) return false;
  if (v.includes(":::") || v.split("::").length > 2) return false;

  const [head, tail] = v.split("::");
  const groupPattern = /^[0-9a-f]{1,4}$/;
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const validGroups = [...headGroups, ...tailGroups].every((g) => groupPattern.test(g));
  if (!validGroups) return false;

  if (v.includes("::")) return headGroups.length + tailGroups.length <= 7;
  return headGroups.length === 8;
}

export function isValidIpLiteral(value: string): boolean {
  return isIPv4Literal(value) || isIPv6Literal(value);
}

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

  return isValidIpLiteral(value) ? value.toLowerCase() : null;
}
