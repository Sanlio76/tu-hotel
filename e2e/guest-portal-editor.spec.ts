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
const anon = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });

const CAPTURAS = "D:/Desktop/IMAGENES";

function isoPlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe("Configuración: editor por bloques de «Mi estadía» (Paquete 26, M2)", () => {
  test("agregar texto y wifi, ordenar, ocultar, guardar y verlo en el portal; el PIN no se oculta y el acompañante no ve lo privado", async ({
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
      // Arrancamos sin layout guardado: el editor abre con el diseño por defecto.
      const restSettings = { ...origSettings };
      delete restSettings.guest_portal_layout;
      await db
        .from("hotels")
        .update({ settings: { ...restSettings, guest_companions_max: 6 } })
        .eq("id", hotelId);

      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Editor Titular",
          email: `qa-editor-${Date.now()}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-EDITOR-${Date.now()}`,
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
      const titularToken = booking!.checkin_token as string;
      const stay = `/h/${slug}/mi-estadia/${titularToken}`;

      await mkdir(CAPTURAS, { recursive: true });

      await page.setViewportSize({ width: 1440, height: 900 });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/settings?tab=checkin`);
      await expect(page.getByRole("heading", { name: "Portal del huésped", exact: true })).toBeVisible();
      const editor = page.getByTestId("guest-portal-editor");
      await expect(editor).toBeVisible();
      await expect(page.getByTestId("portal-editor-preview")).toBeVisible();

      // El PIN: fijo, sin botón de ocultar habilitado.
      const pinRow = page.locator('[data-testid="portal-block-row"][data-block-type="pin"]');
      await expect(pinRow).toContainText("Fijo");
      await expect(pinRow.getByRole("button", { name: /Ocultar bloque/ })).toBeDisabled();

      // Agregar texto y completar título/cuerpo: se ve en la vista previa.
      await editor.getByRole("button", { name: /Agregar bloque/ }).click();
      await editor.getByRole("button", { name: /Texto y título/ }).click();
      const panel = page.getByTestId("portal-block-editor");
      await panel.getByLabel("Título (español)", { exact: true }).fill("Bienvenida QA");
      await panel.getByLabel("Texto (español)", { exact: true }).fill("Texto QA del editor M2");
      await expect(page.getByTestId("portal-editor-preview")).toContainText("Texto QA del editor M2");
      await expect(page.getByTestId("portal-editor-dirty")).toBeVisible();

      // Agregar wifi: red y clave en la vista previa.
      await editor.getByRole("button", { name: /Agregar bloque/ }).click();
      await editor.getByRole("button", { name: /^📶 Wifi$|Wifi$/ }).last().click();
      await panel.getByLabel("Red wifi", { exact: true }).fill("WifiQA");
      await panel.getByLabel("Clave wifi", { exact: true }).fill("claveQA123");
      await expect(page.getByTestId("portal-editor-preview")).toContainText("WifiQA");

      // Reordenar con el teclado (botón Subir): la fila wifi queda sobre la de texto.
      const rowTypes = () =>
        page
          .getByTestId("portal-block-row")
          .evaluateAll((els) => els.map((e) => e.getAttribute("data-block-type")));
      let types = await rowTypes();
      expect(types.indexOf("wifi")).toBeGreaterThan(types.indexOf("texto"));
      await page.getByRole("button", { name: "Subir bloque Wifi" }).click();
      types = await rowTypes();
      expect(types.indexOf("wifi")).toBeLessThan(types.indexOf("texto"));

      // Ocultar y volver a mostrar el wifi: sale y vuelve en la vista previa.
      await page.getByRole("button", { name: "Ocultar bloque Wifi" }).click();
      await expect(page.getByTestId("portal-editor-preview")).not.toContainText("WifiQA");
      await page.getByRole("button", { name: "Mostrar bloque Wifi" }).click();
      await expect(page.getByTestId("portal-editor-preview")).toContainText("WifiQA");

      // El texto queda «no visible para acompañantes» (se guarda así).
      await page.locator('[data-block-type="texto"]').getByRole("button", { name: "Editar bloque Bienvenida QA" }).click();
      await panel.getByLabel("Visible para acompañantes").uncheck();

      // Guardar: vuelve a la pestaña con el aviso.
      await page.getByRole("button", { name: "Guardar diseño del portal" }).click();
      await expect(page.getByText("Diseño del portal guardado")).toBeVisible({ timeout: 30_000 });
      await expect(page).toHaveURL(/tab=checkin/);

      // En móvil el editor se apila: lista arriba, vista previa abajo.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByTestId("guest-portal-editor").scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-editor-390.png` });

      // El portal real muestra ambos bloques (titular) a 390 y 1440.
      await page.goto(stay);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByText("Texto QA del editor M2")).toBeVisible();
      await expect(page.getByText("WifiQA")).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-editor-mi-estadia-390.png` });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(page.getByText("Texto QA del editor M2")).toBeVisible();
      await expect(page.getByText("WifiQA")).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-editor-mi-estadia-1440.png` });

      // Como acompañante: el texto privado no se ve, el wifi sí, el PIN tampoco.
      const creada = await anon().rpc("create_portal_companion", {
        p_titular_token: titularToken,
        p_label: "Grupo QA",
      });
      expect(creada.error).toBeNull();
      const companionToken = (creada.data as { token: string }).token;
      await page.goto(`/h/${slug}/mi-estadia/${companionToken}`);
      await expect(page.getByTestId("companion-banner")).toBeVisible();
      await expect(page.getByText("Texto QA del editor M2")).toHaveCount(0);
      await expect(page.getByText("WifiQA")).toBeVisible();
      await expect(page.getByTestId("stay-pin")).toHaveCount(0);

      // Ocultar el texto para todos y guardar: el titular ya no lo ve en el portal.
      await page.goto(`/dashboard/${hotelId}/settings?tab=checkin`);
      await page.getByRole("button", { name: "Ocultar bloque Bienvenida QA" }).click();
      await page.getByRole("button", { name: "Guardar diseño del portal" }).click();
      await expect(page.getByText("Diseño del portal guardado")).toBeVisible({ timeout: 30_000 });
      await page.goto(stay);
      await expect(page.getByText("Texto QA del editor M2")).toHaveCount(0);
      await expect(page.getByText("WifiQA")).toBeVisible();
    } finally {
      if (bookingId) {
        await db.from("guest_portal_companions").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
