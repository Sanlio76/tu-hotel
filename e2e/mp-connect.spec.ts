import { createHash } from "node:crypto";
import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// «Conectar con Mercado Pago» (E.148, Fase 3), con Mercado Pago SIMULADO: la página de autorización
// se intercepta en el navegador y nunca se llega a Mercado Pago. Las claves de cobro de la demo no
// se tocan: la prueba de estado cambia solo columnas no sensibles y las restaura.
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

let hotelId = "";
let restoreAccount = false;

test.beforeAll(async () => {
  const { data } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
  hotelId = data!.id as string;
});

test.afterEach(async () => {
  // Los intentos de conexión no son historial: se borran los de la prueba.
  await admin.from("mp_oauth_states").delete().eq("hotel_id", hotelId);
  if (restoreAccount) {
    await admin
      .from("hotel_payment_accounts")
      .update({ connection: "manual", mp_user_id: null, connected_at: null, reconnect_reason: null })
      .eq("hotel_id", hotelId);
    restoreAccount = false;
  }
});

test.describe("Conectar con Mercado Pago (E.148, Fase 3)", () => {
  test("el botón manda a autorizar con state y PKCE; el regreso valida el state", async ({ page }) => {
    test.skip(!process.env.MP_OAUTH_CLIENT_ID || !process.env.MP_OAUTH_CLIENT_SECRET, "Sin la aplicación OAuth configurada");
    test.setTimeout(90_000);

    await page.route("https://auth.mercadopago.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Mercado Pago simulado</h1>" }),
    );

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/settings?tab=cobros`);
    await page.getByRole("button", { name: "Conectar con Mercado Pago" }).click();
    await page.waitForURL(/^https:\/\/auth\.mercadopago\.com\/authorization/);

    const url = new URL(page.url());
    const state = url.searchParams.get("state")!;
    expect(url.searchParams.get("client_id")).toBe(process.env.MP_OAUTH_CLIENT_ID!.trim());
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/payments\/mp\/oauth\/callback$/);
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // En la base queda el hash del state, nunca el valor.
    const stateHash = createHash("sha256").update(state).digest("hex");
    const { data: rows } = await admin.from("mp_oauth_states").select("state_hash, sandbox, consumed_at").eq("hotel_id", hotelId);
    expect(rows).toEqual([{ state_hash: stateHash, sandbox: true, consumed_at: null }]);

    // El hotel cancela en Mercado Pago: vuelve a Cobros con el aviso y el intento queda usado.
    await page.goto(`/api/payments/mp/oauth/callback?error=access_denied&state=${state}`);
    await expect(page).toHaveURL(new RegExp(`/dashboard/${hotelId}/settings\\?tab=cobros`));
    await expect(page.getByText("No se conectó: la autorización en Mercado Pago se canceló.")).toBeVisible();
    const { data: after } = await admin.from("mp_oauth_states").select("consumed_at").eq("state_hash", stateHash).single();
    expect(after!.consumed_at).not.toBeNull();

    // La cuenta de la demo sigue igual (cargada a mano).
    const { data: account } = await admin.from("hotel_payment_accounts").select("connection").eq("hotel_id", hotelId).single();
    expect(account!.connection).toBe("manual");
  });

  test("un regreso sin intento propio no conecta", async ({ page }) => {
    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/api/payments/mp/oauth/callback?code=falso&state=${"x".repeat(43)}`);
    await expect(page).not.toHaveURL(/settings/);
    const { data: account } = await admin.from("hotel_payment_accounts").select("connection").eq("hotel_id", hotelId).single();
    expect(account!.connection).toBe("manual");
  });

  test("cuenta conectada: muestra cuenta y modo, sin claves a mano; «Reconectar» si dejó de servir", async ({ page }) => {
    test.setTimeout(90_000);
    restoreAccount = true;
    await admin
      .from("hotel_payment_accounts")
      .update({ connection: "oauth", mp_user_id: "3916313395", connected_at: new Date().toISOString() })
      .eq("hotel_id", hotelId);

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/settings?tab=cobros`);
    const box = page.getByTestId("mp-connection");
    await expect(box.getByText("Conectada con Mercado Pago")).toBeVisible();
    await expect(box).toContainText("Cuenta ···3395");
    await expect(box.getByRole("button", { name: "Desconectar Mercado Pago" })).toBeVisible();
    await expect(page.getByLabel("Token de acceso de Mercado Pago")).toHaveCount(0);

    await admin.from("hotel_payment_accounts").update({ reconnect_reason: "Mercado Pago revocó el permiso" }).eq("hotel_id", hotelId);
    await page.reload();
    await expect(box.getByText("Hay que reconectar")).toBeVisible();
    await expect(box).toContainText("Mercado Pago revocó el permiso");
    await expect(box.getByRole("button", { name: "Reconectar" })).toBeVisible();
  });
});
