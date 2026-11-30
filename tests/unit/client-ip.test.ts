import { describe, expect, it } from "vitest";

import { clientIpFromHeaders, trustedIpHeaderName } from "@/lib/client-ip-address";

function headersWith(entries: Record<string, string>): Headers {
  const h = new Headers();
  for (const [key, value] of Object.entries(entries)) h.set(key, value);
  return h;
}

describe("clientIpFromHeaders", () => {
  it("lee solo la cabecera configurada", () => {
    const h = headersWith({
      "x-nf-client-connection-ip": "203.0.113.7",
      "x-forwarded-for": "198.51.100.99",
      "x-real-ip": "198.51.100.98",
    });
    expect(clientIpFromHeaders(h, "x-nf-client-connection-ip")).toBe("203.0.113.7");
  });

  it("ignora un X-Forwarded-For falso aunque no haya otra cabecera válida", () => {
    const h = headersWith({ "x-forwarded-for": "203.0.113.7" });
    expect(clientIpFromHeaders(h, "x-nf-client-connection-ip")).toBeNull();
  });

  it("normaliza IPv6", () => {
    const h = headersWith({ "cf-connecting-ip": "2001:DB8::1" });
    expect(clientIpFromHeaders(h, "CF-Connecting-IP")).toBe("2001:db8::1");
  });

  it("rechaza valores que no son una sola IP literal", () => {
    for (const value of ["no-es-ip", "203.0.113.7, 10.0.0.1", "203.0.113.7:443", ""]) {
      const h = headersWith({ "x-nf-client-connection-ip": value });
      expect(clientIpFromHeaders(h, "x-nf-client-connection-ip")).toBeNull();
    }
  });

  it("devuelve null si la cabecera configurada falta o no hay configuración", () => {
    expect(clientIpFromHeaders(new Headers(), "x-nf-client-connection-ip")).toBeNull();
    expect(clientIpFromHeaders(headersWith({ "x-nf-client-connection-ip": "203.0.113.7" }), "")).toBeNull();
  });
});

describe("trustedIpHeaderName", () => {
  it("normaliza el nombre configurado", () => {
    expect(trustedIpHeaderName("  CF-Connecting-IP  ")).toBe("cf-connecting-ip");
  });

  it("devuelve null si no hay configuración", () => {
    expect(trustedIpHeaderName("")).toBeNull();
    expect(trustedIpHeaderName(null)).toBeNull();
  });
});
