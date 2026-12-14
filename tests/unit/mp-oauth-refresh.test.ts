import { describe, expect, it } from "vitest";

import { refreshAccessToken } from "@/lib/mp-oauth";
import { runMpTokenRefresh, type RefreshAdmin } from "@/lib/mp-oauth-refresh";

// Base y Mercado Pago simulados; valores ficticios.
const NOW = new Date("2027-01-10T12:00:00Z");
const config = { clientId: "123", clientSecret: "secreto-ficticio" };

type Account = { hotel_id: string; sandbox: boolean; token_expires_at: string };

function fakeAdmin(accounts: Account[], opts: { refresh?: Record<string, string | null>; storeError?: boolean } = {}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const filters: Record<string, unknown> = {};
  const admin: RefreshAdmin = {
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "mp_oauth_refresh_token") {
        const id = String(args.p_hotel_id);
        return { data: opts.refresh && id in opts.refresh ? opts.refresh[id] : `TG-${id}`, error: null };
      }
      if (fn === "store_mp_refreshed_tokens" && opts.storeError) return { data: null, error: { message: "otro modo" } };
      return { data: null, error: null };
    },
    from: () => ({
      select: () => ({
        eq: (c, v) => {
          filters[c] = v;
          return {
            is: (c2, v2) => {
              filters[c2] = v2;
              return {
                lt: async (c3, v3) => {
                  filters[c3] = v3;
                  return { data: accounts, error: null };
                },
              };
            },
          };
        },
      }),
    }),
  };
  return { admin, calls, filters };
}

function mpReplies(byRefresh: Record<string, { status: number; body: unknown }>) {
  const seen: Array<Record<string, unknown>> = [];
  const impl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    seen.push(body);
    const reply = byRefresh[String(body.refresh_token)] ?? { status: 500, body: {} };
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
  return { impl, seen };
}

const ok = (prefix = "TEST-") => ({
  status: 200,
  body: { access_token: `${prefix}nuevo`, refresh_token: "TG-nuevo", expires_in: 15552000 },
});

describe("renovación de permisos de Mercado Pago (E.148 Fase 4)", () => {
  it("renueva en el mismo modo y guarda el par nuevo; busca solo conectadas, sin reconectar y por vencer", async () => {
    const { admin, calls, filters } = fakeAdmin([{ hotel_id: "h1", sandbox: true, token_expires_at: "2027-01-20T00:00:00Z" }]);
    const mp = mpReplies({ "TG-h1": ok() });
    const summary = await runMpTokenRefresh({ admin, config, now: NOW, fetchImpl: mp.impl });

    expect(summary).toEqual({ checked: 1, renewed: 1, needsReconnect: 0, retryLater: 0 });
    expect(mp.seen[0]).toMatchObject({ grant_type: "refresh_token", refresh_token: "TG-h1", test_token: true });
    expect(calls.find((c) => c.fn === "store_mp_refreshed_tokens")?.args).toMatchObject({
      p_hotel_id: "h1",
      p_access_token: "TEST-nuevo",
      p_refresh_token: "TG-nuevo",
    });
    expect(filters).toMatchObject({ connection: "oauth", reconnect_reason: null, token_expires_at: "2027-02-09T12:00:00.000Z" });
  });

  it("si Mercado Pago rechaza (revocado) o devuelve otro modo, marca «Reconectar»", async () => {
    const { admin, calls } = fakeAdmin([
      { hotel_id: "h1", sandbox: true, token_expires_at: "2027-01-20T00:00:00Z" },
      { hotel_id: "h2", sandbox: true, token_expires_at: "2027-01-20T00:00:00Z" },
    ]);
    const mp = mpReplies({ "TG-h1": { status: 400, body: { error: "invalid_grant" } }, "TG-h2": ok("APP_USR-") });
    const summary = await runMpTokenRefresh({ admin, config, now: NOW, fetchImpl: mp.impl });

    expect(summary).toEqual({ checked: 2, renewed: 0, needsReconnect: 2, retryLater: 0 });
    const marks = calls.filter((c) => c.fn === "mark_mp_reconnect").map((c) => c.args);
    expect(marks).toEqual([
      { p_hotel_id: "h1", p_reason: "Mercado Pago no renovó el permiso (revocado o vencido)" },
      { p_hotel_id: "h2", p_reason: "Mercado Pago devolvió credenciales de otro modo" },
    ]);
    expect(calls.some((c) => c.fn === "store_mp_refreshed_tokens")).toBe(false);
  });

  it("un problema pasajero se reintenta otro día, salvo que el permiso ya haya vencido", async () => {
    const { admin, calls } = fakeAdmin([
      { hotel_id: "h1", sandbox: true, token_expires_at: "2027-01-20T00:00:00Z" },
      { hotel_id: "h2", sandbox: true, token_expires_at: "2027-01-01T00:00:00Z" },
    ]);
    const mp = mpReplies({ "TG-h1": { status: 503, body: {} }, "TG-h2": { status: 503, body: {} } });
    const summary = await runMpTokenRefresh({ admin, config, now: NOW, fetchImpl: mp.impl });

    expect(summary).toEqual({ checked: 2, renewed: 0, needsReconnect: 1, retryLater: 1 });
    expect(calls.filter((c) => c.fn === "mark_mp_reconnect").map((c) => c.args)).toEqual([
      { p_hotel_id: "h2", p_reason: "El permiso venció" },
    ]);
  });

  it("si no se puede guardar el par nuevo, marca «Reconectar» (el token anterior ya no sirve)", async () => {
    const { admin, calls } = fakeAdmin([{ hotel_id: "h1", sandbox: true, token_expires_at: "2027-01-20T00:00:00Z" }], {
      storeError: true,
    });
    const summary = await runMpTokenRefresh({ admin, config, now: NOW, fetchImpl: mpReplies({ "TG-h1": ok() }).impl });
    expect(summary.needsReconnect).toBe(1);
    expect(calls.find((c) => c.fn === "mark_mp_reconnect")?.args.p_reason).toBe("No se pudo guardar el permiso renovado");
  });

  it("sin refresh guardado, marca «Reconectar» sin llamar a Mercado Pago", async () => {
    const { admin } = fakeAdmin([{ hotel_id: "h1", sandbox: true, token_expires_at: "2027-01-20T00:00:00Z" }], {
      refresh: { h1: null },
    });
    const mp = mpReplies({});
    const summary = await runMpTokenRefresh({ admin, config, now: NOW, fetchImpl: mp.impl });
    expect(summary.needsReconnect).toBe(1);
    expect(mp.seen).toHaveLength(0);
  });

  it("refreshAccessToken: sin red es pasajero; el resultado no incluye el secreto", async () => {
    const failing = (async () => {
      throw new Error("red");
    }) as unknown as typeof fetch;
    const r = await refreshAccessToken({ config, refreshToken: "TG", sandbox: true, fetchImpl: failing });
    expect(r).toEqual({ ok: false, permanent: false, reason: "No se pudo contactar a Mercado Pago" });
    expect(JSON.stringify(r)).not.toContain("secreto-ficticio");
  });
});
