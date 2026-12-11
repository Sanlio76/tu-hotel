import { existsSync } from "node:fs";

import { expect, request, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PASSWORD = process.env.E2E_HOTEL_ADMIN_PASSWORD ?? "";
const PRIVADO_EMAIL =
  process.env.E2E_EDITOR_PRIVADO_EMAIL ?? "e2e-editor-privado@lagiraldilla.local";
const PLATFORM_EMAIL =
  process.env.E2E_PLATFORM_ADMIN_EMAIL ?? "e2e-platform@lagiraldilla.local";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

test.describe("agenda: pagos de anunciantes (Parte D)", () => {
  test("webhook sin firma da 401; el editor crea la orden y ve el precio; admin ve la orden", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    test.skip(!PASSWORD, "falta E2E_HOTEL_ADMIN_PASSWORD");

    const admin = serviceClient();
    const { data: organizer } = await admin
      .from("agenda_organizers")
      .select("id")
      .eq("name", "E2E Privado SA")
      .single();
    expect(organizer).toBeTruthy();

    const stamp = Date.now();
    const title = `Pago E2E ${stamp}`;
    const { data: pricing } = await admin
      .from("agenda_pricing")
      .insert({ publication_cents: 150000, featured_day_cents: 20000 })
      .select("id")
      .single();

    const { data: event, error: eventError } = await admin
      .from("agenda_events")
      .insert({
        organizer_id: organizer!.id,
        city: "chascomus",
        title,
        summary: "Resumen E2E",
        description: "Descripción E2E.",
        category: "cultura",
        venue_name: "Teatro E2E",
        status: "approved_unpaid",
      })
      .select("id")
      .single();
    expect(eventError).toBeNull();
    const eventId = event!.id as string;

    try {
      // Webhook sin firma -> 401 (secreto ficticio del entorno E2E).
      const api = await request.newContext({ baseURL });
      const webhook = await api.post(
        `/api/agenda/payments/webhook?order=${eventId}&data.id=123456`,
        { data: { type: "payment", data: { id: "123456" } } },
      );
      expect(webhook.status()).toBe(401);

      // Editor privado: paga la publicación (la preferencia real no existe en
      // E2E: queda la orden pendiente con el precio copiado y un aviso claro).
      await page.goto("/login");
      await page.fill("#email", PRIVADO_EMAIL);
      await page.fill("#password", PASSWORD);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.waitForURL(/\/editor\//, { timeout: 30000 });

      await page.goto(`/editor/eventos/${eventId}`);
      await expect(page.getByText("Pago de la publicación")).toBeVisible({
        timeout: 30000,
      });
      await page.getByRole("button", { name: "Pagar publicación" }).click();
      await expect(page).toHaveURL(/\/editor\/pagos/, { timeout: 30000 });
      await expect(page.locator("li", { hasText: title })).toContainText("Pendiente");
      await expect(page.locator("li", { hasText: title })).toContainText("1.500");

      // Admin global: la orden aparece en Pagos y precios.
      await page.getByRole("button", { name: "Salir" }).click();
      await page.goto("/login");
      await page.fill("#email", PLATFORM_EMAIL);
      await page.fill("#password", PASSWORD);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.waitForURL(/\/admin/, { timeout: 30000 });
      await page.goto("/admin/agenda/pagos");
      await expect(page.locator("li", { hasText: title }).first()).toBeVisible({
        timeout: 30000,
      });
      await expect(page.getByText("Precio publicación (vigente)")).toBeVisible();
    } finally {
      await admin.from("agenda_events").delete().eq("id", eventId);
      if (pricing?.id) {
        await admin.from("agenda_pricing").delete().eq("id", pricing.id);
      }
    }
  });
});
