import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

const CAPTURAS = "D:/Desktop/IMAGENES";

function isoPlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe("Editor del portal: plantillas (Paquete 26, M5)", () => {
  test("aplicar Apart conserva el wifi cargado, se puede deshacer hasta guardar y se ve en Mi estadía", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, slug, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const origSettings = (hotel!.settings ?? {}) as Record<string, unknown>;

    let bookingId: string | null = null;
    let guestId: string | null = null;
    try {
      const restSettings = { ...origSettings };
      delete restSettings.guest_portal_layout;
      await db.from("hotels").update({ settings: restSettings }).eq("id", hotelId);

      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Plantillas Titular",
          email: `qa-plantillas-${Date.now()}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-PLANTILLAS-${Date.now()}`,
          guest_id: guestId,
          check_in: isoPlus(0),
          check_out: isoPlus(2),
          adults: 2,
          children: 0,
          status: "checked_in",
          pay_at_hotel: true,
          total_cents: 100000,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;
      const stay = `/h/${slug}/mi-estadia/${booking!.checkin_token}`;

      await mkdir(CAPTURAS, { recursive: true });

      await page.setViewportSize({ width: 1440, height: 900 });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/settings?tab=checkin`);
      const editor = page.getByTestId("guest-portal-editor");
      await expect(editor).toBeVisible({ timeout: 30_000 });
      const panel = page.getByTestId("portal-block-editor");

      // Wifi propio cargado en el editor (sin guardar): debe conservarse.
      await editor.getByRole("button", { name: /Agregar bloque/ }).click();
      await editor.getByRole("button", { name: /^📶 Wifi$|Wifi$/ }).last().click();
      await panel.getByLabel("Red wifi", { exact: true }).fill("WifiConservadaQA");
      await panel.getByLabel("Clave wifi", { exact: true }).fill("clave-qa-123");

      // Cambiar plantilla → elegir Apart: la vista previa muestra su primera página.
      await editor.getByRole("button", { name: "Cambiar plantilla" }).click();
      const templatesPanel = page.getByTestId("portal-templates-panel");
      await expect(templatesPanel).toBeVisible();
      await expect(templatesPanel).toContainText("Boutique");
      await expect(templatesPanel).toContainText("Blanco");
      await templatesPanel.getByRole("button", { name: /Apart/ }).click();
      await expect(page.getByTestId("portal-template-preview")).toContainText(
        "[Bienvenidos a tu apart]",
      );

      // Aplicar pide confirmación (cambia el orden y reemplaza bloques propios).
      await templatesPanel.getByRole("button", { name: "Aplicar plantilla" }).click();
      await expect(templatesPanel).toContainText(/se reemplazan los bloques propios/);
      await templatesPanel.getByRole("button", { name: "Sí, aplicar plantilla" }).click();

      // La plantilla quedó aplicada en la lista y el wifi propio se conservó.
      await expect(page.locator('[data-block-type="texto"]')).toContainText("[Bienvenidos a tu apart]");
      await page.locator('[data-block-type="wifi"]').getByRole("button", { name: "Editar bloque Wifi del apart" }).click();
      await expect(panel.getByLabel("Red wifi", { exact: true })).toHaveValue("WifiConservadaQA");

      // Deshacer (todavía sin guardar) vuelve al diseño anterior.
      await page.getByTestId("portal-template-undo").click();
      await expect(editor).not.toContainText("[Bienvenidos a tu apart]");
      await expect(page.locator('[data-block-type="wifi"]')).toContainText("Wifi");

      // Reaplicar y guardar: el layout queda con las 3 páginas de Apart.
      await editor.getByRole("button", { name: "Cambiar plantilla" }).click();
      await templatesPanel.getByRole("button", { name: /Apart/ }).click();
      await templatesPanel.getByRole("button", { name: "Aplicar plantilla" }).click();
      await templatesPanel.getByRole("button", { name: "Sí, aplicar plantilla" }).click();
      await page.getByRole("button", { name: "Guardar diseño del portal" }).click();
      await expect(page.getByText("Diseño del portal guardado")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("portal-template-undo")).toHaveCount(0);

      const { data: saved } = await db
        .from("hotels")
        .select("settings")
        .eq("id", hotelId)
        .single();
      const layout = (saved!.settings as Record<string, unknown>).guest_portal_layout as {
        pages: Array<{ name_es: string; blocks: Array<{ type: string; network?: string }> }>;
      };
      expect(layout.pages.map((p) => p.name_es)).toEqual(["Mi estadía", "Servicios", "Qué hacer"]);
      const wifiGuardado = layout.pages.flatMap((p) => p.blocks).find((b) => b.type === "wifi");
      expect(wifiGuardado?.network).toBe("WifiConservadaQA");

      // Se ve en Mi estadía: bienvenida de la plantilla + wifi conservado.
      await page.goto(stay);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByText("[Bienvenidos a tu apart]")).toBeVisible();
      await expect(page.getByText("WifiConservadaQA")).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-plantillas-mi-estadia-390.png` });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(page.getByText("[Bienvenidos a tu apart]")).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-plantillas-mi-estadia-1440.png` });
    } finally {
      if (bookingId) await db.from("bookings").delete().eq("id", bookingId);
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
