import { headers } from "next/headers";

import { clientIpFromHeaders } from "@/lib/client-ip-address";

/**
 * IP del cliente para antiabuso (fail-open: `null` si no hay configuración
 * fiable). Netlify fija `x-nf-client-connection-ip`; Cloudflare,
 * `cf-connecting-ip`. En local no hay variable y no se usa ninguna IP.
 */
export async function getClientIp(): Promise<string | null> {
  return clientIpFromHeaders(await headers(), process.env.TRUSTED_IP_HEADER);
}
