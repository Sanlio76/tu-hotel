import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// La renovación en sí se prueba en mp-oauth-refresh.test.ts; acá, la protección de la ruta.
const run = vi.fn(async () => ({ checked: 1, renewed: 1, needsReconnect: 0, retryLater: 0 }));
vi.mock("@/lib/mp-oauth-refresh", () => ({ runMpTokenRefresh: run }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const { POST } = await import("@/app/api/internal/mp-token-refresh/route");
const { NextRequest } = await import("next/server");

const req = (auth?: string) =>
  new NextRequest("https://tuhotel.app/api/internal/mp-token-refresh", {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
  });

describe("ruta interna de renovación (E.148 Fase 4)", () => {
  beforeEach(() => {
    run.mockClear();
    process.env.MP_OAUTH_CLIENT_ID = "123";
    process.env.MP_OAUTH_CLIENT_SECRET = "s";
  });
  afterEach(() => {
    delete process.env.MP_REFRESH_CRON_SECRET;
    delete process.env.MP_OAUTH_CLIENT_ID;
    delete process.env.MP_OAUTH_CLIENT_SECRET;
  });

  it("sin secreto configurado queda inactiva (503) y no renueva", async () => {
    expect((await POST(req("Bearer algo"))).status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });

  it("con secreto equivocado o sin él responde 401", async () => {
    process.env.MP_REFRESH_CRON_SECRET = "secreto-cron-ficticio";
    expect((await POST(req("Bearer otro"))).status).toBe(401);
    expect((await POST(req())).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("con el secreto correcto renueva y devuelve solo cantidades", async () => {
    process.env.MP_REFRESH_CRON_SECRET = "secreto-cron-ficticio";
    const res = await POST(req("Bearer secreto-cron-ficticio"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, checked: 1, renewed: 1, needsReconnect: 0, retryLater: 0 });
  });
});
