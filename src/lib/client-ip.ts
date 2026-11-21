import { headers } from "next/headers";

/**
 * Dirección IP del cliente (best-effort). Detrás de proxies se toma la primera
 * IP de `x-forwarded-for`. Es una heurística para antiabuso, no una garantía:
 * en producción conviene complementarla con un rate-limit en el borde.
 */
export async function getClientIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return h.get("x-real-ip") ?? null;
}
