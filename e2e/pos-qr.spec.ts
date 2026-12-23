import { existsSync } from "node:fs";

import { expect, request, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PASSWORD = DEMO.owner.password;

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

test.describe("comercio: QR dinámico de Mercado Pago", () => {
  test("webhook sin firma da 401 y el cobro QR con token falso avisa sin dejar pendientes", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(240_000);
    test.skip(!PASSWORD, "falta E2E_HOTEL_ADMIN_PASSWORD");

    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, enabled_modules, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const originalModules = hotel!.enabled_modules as string[];
    const originalSettings = hotel!.settings as Record<string, unknown>;
    await admin
      .from("hotels")
      .update({
        enabled_modules: Array.from(new Set([...originalModules, "comercio"])),
        settings: { ...originalSettings, modules_configured: true },
      })
      .eq("id", hotelId);

    const stamp = Date.now();
    const pointName = `Punto QR E2E ${stamp}`;
    const productName = `Prod QR E2E ${stamp}`;
    const { data: point } = await admin
      .from("pos_points")
      .insert({ hotel_id: hotelId, name: pointName, active: true })
      .select("id")
      .single();
    await admin.from("pos_products").insert({
      hotel_id: hotelId,
      point_id: point!.id,
      category: "QR E2E",
      name: productName,
      price_cents: 1500,
      active: true,
    });
    // Cuenta MP propia del punto vía RPC (secretos a Vault), como platform admin.
    const platformClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    await platformClient.auth.signInWithPassword({
      email: process.env.E2E_PLATFORM_ADMIN_EMAIL ?? "e2e-platform@lagiraldilla.local",
      password: PASSWORD,
    });
    const { error: accountError } = await platformClient.rpc(
      "set_pos_payment_account",
      {
        p_point_id: point!.id,
        p_access_token: "TEST-E2E-QR-TOKEN",
        p_webhook_secret: "e2e-qr-webhook-secret",
        p_sandbox: true,
        p_enabled: true,
      },
    );
    expect(accountError?.message ?? null).toBeNull();

    // Venta pendiente sembrada para el webhook.
    const { data: maxRows } = await admin
      .from("pos_sales")
      .select("number")
      .eq("hotel_id", hotelId)
      .order("number", { ascending: false })
      .limit(1);
    const nextNumber = ((maxRows?.[0]?.number as number) ?? 0) + 1;
    const { data: pendingSale } = await admin
      .from("pos_sales")
      .insert({
        hotel_id: hotelId,
        point_id: point!.id,
        number: nextNumber,
        status: "pending_payment",
        payment_method: "qr",
        total_cents: 1500,
      })
      .select("id")
      .single();

    try {
      const api = await request.newContext({ baseURL });
      const webhook = await api.post(
        `/api/pos/payments/webhook?sale=${pendingSale!.id}&data.id=999`,
        { data: { type: "payment", data: { id: "999" } } },
      );
      expect(webhook.status()).toBe(401);

      // Vender con QR: la preferencia con token falso falla en Mercado Pago
      // y la pantalla avisa (sin dejar una venta pendiente colgada visible).
      const { enrolledMfa } = await login(page, DEMO.owner.email, DEMO.owner.password);
      expect(enrolledMfa).toBe(false);
      await page.goto(`/dashboard/${hotelId}/comercio`);
      await expect(page.getByRole("heading", { name: "Comercio" })).toBeVisible({ timeout: 30000 });
      await page.locator("#pos-point-select").fill(pointName);
      await page.getByRole("button", { name: pointName, exact: true }).click();
      await page.getByText(productName, { exact: true }).click();
      // Etapa 16: el medio de pago se elige con chips (mismo valor `qr` al enviar).
      await page.getByRole("button", { name: "QR", exact: true }).click();
      await page.getByRole("button", { name: "Confirmar cobro" }).click();
      await expect(page.getByText(/Mercado Pago no generó el QR/)).toBeVisible({ timeout: 30000 });

      const { data: stuck } = await admin
        .from("pos_sales")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("point_id", point!.id)
        .eq("status", "pending_payment")
        .neq("id", pendingSale!.id);
      expect(stuck?.length ?? 0).toBe(0);
    } finally {
      // Los ítems se borran en cascada con sus ventas. Nunca filtrar por hotel:
      // antes se borraban los ítems de TODAS las ventas del hotel demo.
      await admin.from("pos_sales").delete().eq("point_id", point!.id);
      await admin.from("pos_products").delete().eq("point_id", point!.id);
      await admin.from("pos_payment_accounts").delete().eq("point_id", point!.id);
      await admin.from("pos_points").delete().eq("id", point!.id);
      await admin
        .from("hotels")
        .update({ enabled_modules: originalModules, settings: originalSettings })
        .eq("id", hotelId);
    }
  });
});
