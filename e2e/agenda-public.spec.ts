import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PASSWORD = process.env.E2E_HOTEL_ADMIN_PASSWORD ?? "";
const OWNER_EMAIL = process.env.E2E_HOTEL_ADMIN_EMAIL ?? "";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

async function loginHotel(page: Page) {
  await page.goto("/login");
  await page.fill("#email", OWNER_EMAIL);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/(dashboard|admin|editor)(\/|$)/, { timeout: 30000 });
}

test.describe("agenda: público, kiosco y panel (Parte C)", () => {
  test("evento visible en el sitio, en el kiosco y destacado desde el panel; módulo apagado da 404", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    test.skip(!PASSWORD || !OWNER_EMAIL, "faltan credenciales E2E del hotel");

    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, slug, city, enabled_modules, settings, published")
      .eq("slug", "demo-giraldilla")
      .single();
    expect(hotel).toBeTruthy();
    const hotelId = hotel!.id as string;
    const originalModules = hotel!.enabled_modules as string[];
    const originalSettings = hotel!.settings as Record<string, unknown>;

    // Organismo municipal E2E ya provisionado en global-setup.
    const { data: organizer } = await admin
      .from("agenda_organizers")
      .select("id")
      .eq("name", "E2E Municipalidad")
      .single();
    expect(organizer).toBeTruthy();

    const stamp = Date.now();
    const titleA = `Kiosco Uno E2E ${stamp}`;
    const titleB = `Kiosco Dos E2E ${stamp}`;

    async function createPublished(title: string, offsetDays: number) {
      const { data: event, error } = await admin
        .from("agenda_events")
        .insert({
          organizer_id: organizer!.id,
          city: "chascomus",
          title,
          summary: "Resumen E2E",
          description: "Descripción E2E del evento.",
          category: "musica",
          venue_name: "Plaza E2E",
          address: "Calle Falsa 123",
          is_free: true,
          ticket_url: "https://example.com/entradas",
          status: "published",
          published_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      expect(error).toBeNull();
      const start = new Date(Date.now() + offsetDays * 86_400_000);
      start.setHours(20, 0, 0, 0);
      const end = new Date(start.getTime() + 2 * 3_600_000);
      const { error: occError } = await admin.from("agenda_event_occurrences").insert({
        event_id: event!.id,
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
      });
      expect(occError).toBeNull();
      return event!.id as string;
    }

    const eventA = await createPublished(titleA, 1);
    const eventB = await createPublished(titleB, 2);

    // Activar módulo Agenda y ciudad chascomus en el hotel demo.
    await admin
      .from("hotels")
      .update({
        city: "chascomus",
        enabled_modules: Array.from(new Set([...originalModules, "agenda"])),
        settings: { ...originalSettings, modules_configured: true },
      })
      .eq("id", hotelId);

    try {
      // Público: listado y detalle.
      await page.goto(`/h/${hotel!.slug}/agenda`);
      await expect(page.locator("li", { hasText: titleA }).first()).toBeVisible({
        timeout: 30000,
      });
      await page.goto(`/h/${hotel!.slug}/agenda/${eventA}`);
      await expect(page.getByText("Descripción E2E del evento.")).toBeVisible({
        timeout: 30000,
      });
      await expect(
        page.getByRole("link", { name: /Cómo llegar/ }),
      ).toHaveAttribute("href", /google\.com\/maps/);
      await expect(page.getByRole("link", { name: /Agregar a mi calendario/ })).toBeVisible();

      // Contadores desde el navegador (0103): la lista suma la vista y el
      // detalle la apertura; recargar el detalle no vuelve a sumar.
      const statsOf = async () => {
        const { data } = await admin
          .from("agenda_event_stats")
          .select("views, detail_opens")
          .eq("event_id", eventA);
        const rows = (data ?? []) as Array<{ views: number; detail_opens: number }>;
        return {
          views: rows.reduce((a, r) => a + r.views, 0),
          detail_opens: rows.reduce((a, r) => a + r.detail_opens, 0),
        };
      };
      await expect.poll(statsOf, { timeout: 15000 }).toEqual({ views: 1, detail_opens: 1 });
      await page.reload();
      await expect(page.getByText("Descripción E2E del evento.")).toBeVisible({
        timeout: 30000,
      });
      await page.waitForTimeout(2000);
      expect(await statsOf()).toEqual({ views: 1, detail_opens: 1 });

      // Kiosco: carrusel y vuelta al inicio a los 60 s sin uso (espera real).
      // El orden depende de los eventos que ya hay en staging: no se asume que
      // los de la prueba salgan primeros.
      await page.goto(`/h/${hotel!.slug}/agenda/kiosco`);
      const slideTitle = page.getByRole("heading", { level: 2 }).first();
      await expect(slideTitle).toBeVisible({ timeout: 30000 });
      const firstTitle = (await slideTitle.textContent())?.trim() ?? "";
      const next = page.getByRole("button", { name: "Siguiente evento" });
      let found = false;
      for (let i = 0; i < 40; i++) {
        if ((await slideTitle.textContent())?.trim() === titleA) {
          found = true;
          break;
        }
        await next.click();
      }
      expect(found, `el kiosco muestra ${titleA}`).toBe(true);
      // Avanzamos y luego 62 s sin tocar nada: vuelve al primero de la lista.
      await next.click();
      await expect(slideTitle).not.toHaveText(titleA, { timeout: 30000 });
      await page.waitForTimeout(62_000);
      await expect(slideTitle).toHaveText(firstTitle, { timeout: 30000 });

      // Panel del hotel: se ve la agenda y se puede destacar.
      await loginHotel(page);
      await page.goto(`/dashboard/${hotelId}/agenda`);
      const row = page.locator("li", { hasText: titleA }).first();
      await expect(row).toBeVisible({ timeout: 30000 });
      await row.getByRole("button", { name: "Destacar" }).click();
      await expect(page).toHaveURL(/ok=Evento%20destacado/, { timeout: 30000 });
      await expect(page.locator("li", { hasText: titleA }).first()).toContainText(
        "Tu destacado",
      );

      // QR imprimible.
      await page.goto(`/dashboard/${hotelId}/agenda/qr?tipo=tarjeta`);
      await expect(page.getByText(/Qué hacer en Chascomus/)).toBeVisible({
        timeout: 30000,
      });

      // Módulo apagado: todo 404 para este hotel.
      await admin
        .from("hotels")
        .update({
          enabled_modules: originalModules.filter((m) => m !== "agenda"),
        })
        .eq("id", hotelId);
      await page.goto(`/h/${hotel!.slug}/agenda`);
      await expect(
        page.getByRole("heading", { name: "Página no encontrada" }),
      ).toBeVisible({ timeout: 30000 });
      await page.goto(`/h/${hotel!.slug}/agenda/kiosco`);
      await expect(
        page.getByRole("heading", { name: "Página no encontrada" }),
      ).toBeVisible({ timeout: 30000 });
    } finally {
      await admin.from("agenda_events").delete().in("id", [eventA, eventB]);
      await admin
        .from("hotels")
        .update({ enabled_modules: originalModules, settings: originalSettings })
        .eq("id", hotelId);
    }
  });
});
