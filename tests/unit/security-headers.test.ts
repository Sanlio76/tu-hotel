import { describe, expect, it } from "vitest";

import config from "../../next.config";

type HeaderEntry = { key: string; value: string };
type HeaderRule = { source: string; headers: HeaderEntry[] };

async function reglas(): Promise<HeaderRule[]> {
  const headers = config.headers as unknown as () => HeaderRule[] | Promise<HeaderRule[]>;
  return headers();
}

describe("cabeceras de seguridad", () => {
  it("se aplican a todas las rutas", async () => {
    const reglasObtenidas = await reglas();
    expect(reglasObtenidas).toHaveLength(1);
    expect(reglasObtenidas[0]?.source).toBe("/:path*");
  });

  it("incluyen CSP y protecciones básicas", async () => {
    const cabeceras = (await reglas())[0]?.headers ?? [];
    const keys = cabeceras.map((h) => h.key.toLowerCase());
    for (const esperada of [
      "content-security-policy",
      "x-content-type-options",
      "x-frame-options",
      "referrer-policy",
      "permissions-policy",
    ]) {
      expect(keys).toContain(esperada);
    }
  });

  it("la CSP bloquea objetos y enmarcado", async () => {
    const cabeceras = (await reglas())[0]?.headers ?? [];
    const csp = cabeceras.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
  });
});
