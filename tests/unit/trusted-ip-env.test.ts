import { describe, expect, it } from "vitest";

import { checkTrustedIpHeader } from "@/lib/trusted-ip-env";

describe("checkTrustedIpHeader", () => {
  it("acepta una cabecera propia configurada", () => {
    const result = checkTrustedIpHeader("X-Nf-Client-Connection-Ip", "staging");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("x-nf-client-connection-ip");
  });

  it("avisa si falta, con mención especial en producción", () => {
    expect(checkTrustedIpHeader("", "development").ok).toBe(false);
    expect(checkTrustedIpHeader(undefined, "production").message).toContain("antes de producción");
  });

  it("rechaza nombres inválidos y cabeceras que el cliente puede inventar", () => {
    expect(checkTrustedIpHeader("cabecera con espacios", "staging").message).toContain("formato inválido");
    expect(checkTrustedIpHeader("x-forwarded-for", "staging").message).toContain("no es confiable");
    expect(checkTrustedIpHeader("X-Real-IP", "staging").ok).toBe(false);
  });
});
