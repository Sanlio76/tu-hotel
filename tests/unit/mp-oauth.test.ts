import { createHash } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  buildAuthorizeUrl,
  cookieValue,
  exchangeCode,
  maskedMpUser,
  mpOAuthConfig,
  parseCookieValue,
  pkceChallenge,
  randomUrlToken,
  sha256Hex,
} from "@/lib/mp-oauth";

const config = { clientId: "123", clientSecret: "secreto-ficticio", redirectUri: "https://tuhotel.app/api/payments/mp/oauth/callback" };
const HOTEL = "7e4570a2-c6b2-483f-87eb-6e2305e337b0";

function fakeFetch(status: number, body: unknown, seen?: { body?: Record<string, unknown> }) {
  return (async (_url: RequestInfo | URL, init?: RequestInit) => {
    if (seen) seen.body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("mp-oauth (E.148 Fase 3)", () => {
  afterEach(() => {
    delete process.env.MP_OAUTH_CLIENT_ID;
    delete process.env.MP_OAUTH_CLIENT_SECRET;
    delete process.env.MP_OAUTH_CALLBACK_URL;
  });

  it("sin client id o secreto no hay configuración; con ellos arma la URL de regreso", () => {
    expect(mpOAuthConfig("https://tuhotel.app")).toBeNull();
    process.env.MP_OAUTH_CLIENT_ID = "123";
    process.env.MP_OAUTH_CLIENT_SECRET = "s";
    expect(mpOAuthConfig("https://tuhotel.app")?.redirectUri).toBe("https://tuhotel.app/api/payments/mp/oauth/callback");
    process.env.MP_OAUTH_CALLBACK_URL = "https://otra/cb";
    expect(mpOAuthConfig("https://tuhotel.app")?.redirectUri).toBe("https://otra/cb");
  });

  it("PKCE S256 y hash coinciden con node:crypto", async () => {
    const verifier = randomUrlToken();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await pkceChallenge(verifier)).toBe(createHash("sha256").update(verifier).digest("base64url"));
    expect(await sha256Hex("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
  });

  it("la URL de autorización lleva state, PKCE y la URL de regreso", () => {
    const url = new URL(buildAuthorizeUrl({ clientId: "123", redirectUri: config.redirectUri, state: "st", codeChallenge: "ch" }));
    expect(url.origin + url.pathname).toBe("https://auth.mercadopago.com/authorization");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "123",
      response_type: "code",
      state: "st",
      redirect_uri: config.redirectUri,
      code_challenge: "ch",
      code_challenge_method: "S256",
    });
  });

  it("la cookie se arma y se valida", () => {
    const state = randomUrlToken();
    expect(parseCookieValue(cookieValue(HOTEL, state))).toEqual({ hotelId: HOTEL, state });
    expect(parseCookieValue(undefined)).toBeNull();
    expect(parseCookieValue("sin-punto")).toBeNull();
    expect(parseCookieValue(`no-es-uuid.${state}`)).toBeNull();
  });

  it("canje en modo prueba: pide test_token y devuelve los datos", async () => {
    const seen: { body?: Record<string, unknown> } = {};
    const r = await exchangeCode({
      config,
      code: "c",
      codeVerifier: "v",
      sandbox: true,
      fetchImpl: fakeFetch(200, { access_token: "TEST-a", refresh_token: "TG-r", user_id: 3916313395, expires_in: 15552000 }, seen),
    });
    expect(r).toEqual({ ok: true, accessToken: "TEST-a", refreshToken: "TG-r", userId: "3916313395", expiresIn: 15552000 });
    expect(seen.body).toMatchObject({ grant_type: "authorization_code", code_verifier: "v", test_token: true, redirect_uri: config.redirectUri });
  });

  it("rechaza credenciales de otro modo, datos incompletos y errores de Mercado Pago", async () => {
    const base = { config, code: "c", codeVerifier: "v", sandbox: true };
    expect(await exchangeCode({ ...base, fetchImpl: fakeFetch(200, { access_token: "APP_USR-a", refresh_token: "r", user_id: 1, expires_in: 10 }) })).toEqual({
      ok: false,
      reason: "La cuenta conectada no corresponde al modo elegido",
    });
    expect((await exchangeCode({ ...base, fetchImpl: fakeFetch(200, { access_token: "TEST-a", user_id: 1, expires_in: 10 }) })).ok).toBe(false);
    expect(await exchangeCode({ ...base, fetchImpl: fakeFetch(400, { error: "invalid_grant" }) })).toEqual({
      ok: false,
      reason: "El código venció o ya se usó",
    });
    const failing = (async () => {
      throw new Error("red");
    }) as unknown as typeof fetch;
    expect(await exchangeCode({ ...base, fetchImpl: failing })).toEqual({ ok: false, reason: "No se pudo contactar a Mercado Pago" });
  });

  it("los errores no incluyen el secreto ni los tokens", async () => {
    const r = await exchangeCode({ config, code: "c", codeVerifier: "v", sandbox: true, fetchImpl: fakeFetch(500, { message: "secreto-ficticio" }) });
    expect(JSON.stringify(r)).not.toContain("secreto-ficticio");
  });

  it("muestra solo los últimos 4 dígitos de la cuenta", () => {
    expect(maskedMpUser("3916313395")).toBe("···3395");
    expect(maskedMpUser(null)).toBe("");
  });
});
