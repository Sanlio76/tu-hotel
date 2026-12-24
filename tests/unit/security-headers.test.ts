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
    expect(reglasObtenidas[0]?.source).toBe("/:path*");
    expect(reglasObtenidas).toHaveLength(2);
  });

  it("la ruta interna de pantallas del huésped solo se puede enmarcar desde el propio origen", async () => {
    const reglasObtenidas = await reglas();
    const pantallas = reglasObtenidas.find((r) => r.source === "/preview/:hotelId/pantallas");
    expect(pantallas).toBeTruthy();
    const csp = pantallas?.headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain("frame-ancestors 'none'");
    const xfo = pantallas?.headers.find((h) => h.key === "X-Frame-Options")?.value ?? "";
    expect(xfo).toBe("SAMEORIGIN");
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

  it("la CSP permite el script de Web Analytics de Cloudflare y su envío (D-184)", async () => {
    const cabeceras = (await reglas())[0]?.headers ?? [];
    const csp = cabeceras.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    const directiva = (nombre: string) =>
      csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${nombre} `)) ?? "";
    expect(directiva("script-src")).toContain("https://static.cloudflareinsights.com");
    expect(directiva("script-src")).not.toMatch(/(^|\s)https:(\s|$)/);
    expect(directiva("connect-src")).toMatch(/(^|\s)https:(\s|$)/);
  });

  it("la CSP permite la PWA propia y solo la cámara del propio origen", async () => {
    const cabeceras = (await reglas())[0]?.headers ?? [];
    const csp = cabeceras.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    const permissions =
      cabeceras.find((h) => h.key === "Permissions-Policy")?.value ?? "";
    expect(permissions).toContain("camera=(self)");
    expect(permissions).not.toContain("camera=*");
  });
});
