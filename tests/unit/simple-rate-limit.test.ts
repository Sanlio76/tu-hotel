import { describe, expect, it } from "vitest";

import { createFixedWindowLimiter } from "@/lib/simple-rate-limit";

describe("createFixedWindowLimiter", () => {
  it("permite hasta el límite y corta el exceso dentro de la ventana", () => {
    const limiter = createFixedWindowLimiter(3, 60_000);
    expect(limiter.take("1.2.3.4", 0)).toBe(true);
    expect(limiter.take("1.2.3.4", 1)).toBe(true);
    expect(limiter.take("1.2.3.4", 2)).toBe(true);
    expect(limiter.take("1.2.3.4", 3)).toBe(false);
    expect(limiter.take("1.2.3.4", 59_999)).toBe(false);
  });

  it("reinicia al vencer la ventana y no mezcla claves", () => {
    const limiter = createFixedWindowLimiter(1, 1_000);
    expect(limiter.take("a", 0)).toBe(true);
    expect(limiter.take("a", 500)).toBe(false);
    expect(limiter.take("b", 500)).toBe(true);
    expect(limiter.take("a", 1_000)).toBe(true);
  });
});
