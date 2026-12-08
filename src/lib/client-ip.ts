import { headers } from "next/headers";

import {
  clientIpFromHeaders,
  trustedIpHmacSecret,
  trustedIpSignatureHeaderName,
  verifyTrustedIpSignature,
} from "@/lib/client-ip-address";

/**
 * IP del cliente para antiabuso. La plataforma (Netlify/Cloudflare) fija una
 * cabecera de confianza; con `TRUSTED_IP_HMAC_SECRET` configurado, además debe
 * venir firmada (HMAC-SHA256 hex en `TRUSTED_IP_HMAC_HEADER`). Sin firma válida
 * o sin cabecera devuelve `null` (fail-open; `TRUSTED_IP_REQUIRED` lo cierra).
 */
export async function getClientIp(): Promise<{
  ip: string | null;
  signature: string | null;
}> {
  const h = await headers();
  const ip = clientIpFromHeaders(h);
  if (!ip) return { ip: null, signature: null };

  const secret = trustedIpHmacSecret();
  if (!secret) return { ip, signature: null };

  const signature = h.get(trustedIpSignatureHeaderName())?.trim().slice(0, 128) ?? null;
  if (!verifyTrustedIpSignature(ip, signature, secret)) {
    return { ip: null, signature: null };
  }

  return { ip, signature };
}
