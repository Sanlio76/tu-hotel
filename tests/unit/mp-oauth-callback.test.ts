import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Base y Mercado Pago simulados: valores ficticios.
const HOTEL = "7e4570a2-c6b2-483f-87eb-6e2305e337b0";
const STATE = "s".repeat(43);

let consumeResult: { data: unknown; error: unknown };
let completeCalls: Array<Record<string, unknown>>;
let completeError: unknown;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string) => {
      if (name !== "consume_mp_oauth_state") throw new Error(name);
      return consumeResult;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name !== "complete_mp_connect") throw new Error(name);
      completeCalls.push(args);
      return { data: HOTEL, error: completeError };
    },
  }),
}));

const { GET } = await import("@/app/api/payments/mp/oauth/callback/route");
const { NextRequest } = await import("next/server");

function request(query: string, cookie: string | null = `${HOTEL}.${STATE}`) {
  return new NextRequest(`https://tuhotel.app/api/payments/mp/oauth/callback${query}`, {
    headers: cookie ? { cookie: `mp_oauth=${cookie}` } : {},
  });
}

function target(res: Response) {
  const url = new URL(res.headers.get("location")!);
  return { path: url.pathname, ok: url.searchParams.get("ok"), error: url.searchParams.get("error") };
}

describe("regreso de «Conectar con Mercado Pago» (E.148 Fase 3)", () => {
  beforeEach(() => {
    process.env.MP_OAUTH_CLIENT_ID = "123";
    process.env.MP_OAUTH_CLIENT_SECRET = "secreto-ficticio";
    consumeResult = { data: [{ hotel_id: HOTEL, sandbox: true, code_verifier: "v".repeat(43) }], error: null };
    completeCalls = [];
    completeError = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ access_token: "TEST-acceso", refresh_token: "TG-refresco", user_id: 3916313395, expires_in: 15552000 }),
          { status: 200 },
        ),
      ),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.MP_OAUTH_CLIENT_ID;
    delete process.env.MP_OAUTH_CLIENT_SECRET;
  });

  it("conecta: canjea, guarda por el servidor y vuelve a Cobros sin mostrar tokens", async () => {
    const res = await GET(request(`?code=c1&state=${STATE}`));
    const t = target(res);
    expect(t.path).toBe(`/dashboard/${HOTEL}/settings`);
    expect(t.ok).toBe("Mercado Pago conectado (cuenta ···3395), en modo prueba");
    expect(completeCalls).toHaveLength(1);
    expect(completeCalls[0]).toMatchObject({ p_access_token: "TEST-acceso", p_mp_user_id: "3916313395" });
    expect(res.headers.get("location")).not.toContain("TEST-acceso");
    // La cookie se borra.
    expect(res.headers.get("set-cookie")).toMatch(/mp_oauth=;/);
  });

  it("sin cookie, o con otro state, no consume nada ni canjea", async () => {
    for (const r of [request(`?code=c&state=${STATE}`, null), request(`?code=c&state=${"x".repeat(43)}`)]) {
      const res = await GET(r);
      expect(target(res).error ?? target(res).path).toBeTruthy();
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(completeCalls).toHaveLength(0);
  });

  it("si la base rechaza el state (vencido, usado u otro usuario), no canjea", async () => {
    consumeResult = { data: null, error: { message: "La conexión venció o no es válida" } };
    const t = target(await GET(request(`?code=c&state=${STATE}`)));
    expect(t.error).toMatch(/venció o no es válida/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("si el hotel cancela en Mercado Pago, lo dice y no canjea", async () => {
    const t = target(await GET(request(`?error=access_denied&state=${STATE}`)));
    expect(t.error).toBe("No se conectó: la autorización en Mercado Pago se canceló.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("si Mercado Pago devuelve credenciales de otro modo, no guarda", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ access_token: "APP_USR-x", refresh_token: "r", user_id: 1, expires_in: 10 }), { status: 200 }),
      ),
    );
    const t = target(await GET(request(`?code=c&state=${STATE}`)));
    expect(t.error).toMatch(/no corresponde al modo elegido/);
    expect(completeCalls).toHaveLength(0);
  });

  it("si guardar falla, lo informa", async () => {
    completeError = { message: "La conexión venció o no es válida" };
    const t = target(await GET(request(`?code=c&state=${STATE}`)));
    expect(t.error).toMatch(/No se pudo guardar la conexión/);
  });
});
