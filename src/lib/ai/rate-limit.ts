/**
 * Límite de pedidos en memoria para el asistente.
 *
 * Sirve como freno básico en desarrollo y staging de una sola instancia. En un
 * despliegue con varias instancias o serverless hay que reemplazarlo por un
 * almacén compartido (Redis/Upstash) antes de producción.
 */

export type RateLimitDecision = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};

export type RateLimiter = {
  check: (key: string, now?: number) => RateLimitDecision;
  size: () => number;
};

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
}): RateLimiter {
  const { limit, windowMs } = options;
  const hits = new Map<string, number[]>();

  return {
    check(key, now = Date.now()) {
      const cutoff = now - windowMs;
      const recent = (hits.get(key) ?? []).filter((time) => time > cutoff);

      if (recent.length >= limit) {
        const oldest = recent[0] ?? now;
        hits.set(key, recent);
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: Math.max(0, oldest + windowMs - now),
        };
      }

      recent.push(now);
      hits.set(key, recent);
      return {
        allowed: true,
        remaining: limit - recent.length,
        retryAfterMs: 0,
      };
    },
    size() {
      return hits.size;
    },
  };
}
