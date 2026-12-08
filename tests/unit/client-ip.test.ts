import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  clientIpFromHeaders,
  isValidIpLiteral,
  trustedIpHeaderName,
  trustedIpHmacSecret,
  trustedIpRequired,
  trustedIpSignatureHeaderName,
  verifyTrustedIpSignature,
} from "@/lib/client-ip-address";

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

describe("isValidIpLiteral", () => {
  it("acepta IPv4 e IPv6 válidas y rechaza el resto", () => {
    expect(isValidIpLiteral("203.0.113.7")).toBe(true);
    expect(isValidIpLiteral("2001:db8::1")).toBe(true);
    expect(isValidIpLiteral("2001:DB8::1")).toBe(true);
    expect(isValidIpLiteral("::1")).toBe(true);
    expect(isValidIpLiteral("1:2:3:4:5:6:7:8")).toBe(true);

    expect(isValidIpLiteral("203.0.113.7:443")).toBe(false);
    expect(isValidIpLiteral("203.0.113.7, 10.0.0.1")).toBe(false);
    expect(isValidIpLiteral("999.1.1.1")).toBe(false);
    expect(isValidIpLiteral("1:2:3:4:5:6:7:8:9")).toBe(false);
    expect(isValidIpLiteral("2001:db8::1::2")).toBe(false);
    expect(isValidIpLiteral("no-es-ip")).toBe(false);
  });
});

describe("firma HMAC de la IP de confianza", () => {
  it("acepta una firma válida y rechaza una alterada", () => {
    const secret = "secreto-de-prueba";
    const signature = createHmac("sha256", secret)
      .update("203.0.113.7")
      .digest("hex");

    expect(verifyTrustedIpSignature("203.0.113.7", signature, secret)).toBe(true);
    expect(
      verifyTrustedIpSignature("203.0.113.8", signature, secret),
    ).toBe(false);
    expect(
      verifyTrustedIpSignature("203.0.113.7", signature, "otro-secreto"),
    ).toBe(false);
  });

  it("rechaza firmas ausentes, malformadas o sin secreto", () => {
    expect(verifyTrustedIpSignature("203.0.113.7", null, "secreto")).toBe(false);
    expect(verifyTrustedIpSignature("203.0.113.7", "xyz", "secreto")).toBe(false);
    expect(verifyTrustedIpSignature("203.0.113.7", "a".repeat(64), null)).toBe(false);
    expect(verifyTrustedIpSignature(null, "a".repeat(64), "secreto")).toBe(false);
  });

  it("expone los valores de configuración y el modo fail-closed", () => {
    expect(trustedIpSignatureHeaderName()).toBe("x-trusted-ip-signature");
    expect(trustedIpSignatureHeaderName("  X-Mi-Firma ")).toBe("x-mi-firma");
    expect(trustedIpHmacSecret("  secreto ")).toBe("secreto");
    expect(trustedIpHmacSecret("")).toBeNull();
    expect(trustedIpRequired("true")).toBe(true);
    expect(trustedIpRequired("FALSE")).toBe(false);
    expect(trustedIpRequired()).toBe(false);
  });
});
