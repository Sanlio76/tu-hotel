import { describe, expect, it } from "vitest";

import { createRateLimiter } from "@/lib/ai/rate-limit";

describe("límite de pedidos del asistente", () => {
  it("permite hasta el límite y luego indica cuánto esperar", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1_000 });

    expect(limiter.check("a", 0)).toMatchObject({ allowed: true, remaining: 1 });
    expect(limiter.check("a", 10)).toMatchObject({ allowed: true, remaining: 0 });

    const blocked = limiter.check("a", 20);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterMs).toBe(980);
  });

  it("separa claves y vuelve a habilitar al vencer la ventana", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000 });

    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("b", 0).allowed).toBe(true);
    expect(limiter.check("a", 500).allowed).toBe(false);
    expect(limiter.check("a", 1_001).allowed).toBe(true);
  });
});
