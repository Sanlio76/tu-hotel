/**
 * Limitador simple de ventana fija en memoria (por instancia). Sirve para
 * frenar abuso básico en endpoints públicos sin base de datos (p. ej. el
 * reporte de errores de cliente): no es un límite distribuido exacto entre
 * isolates, pero corta el spam sostenido desde una misma IP.
 */
export function createFixedWindowLimiter(limit: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    /** true si la petición puede seguir; false si superó el límite en la ventana. */
    take(key: string, now: number = Date.now()): boolean {
      const hit = buckets.get(key);
      if (!hit || now >= hit.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return true;
      }
      hit.count += 1;
      return hit.count <= limit;
    },
  };
}
