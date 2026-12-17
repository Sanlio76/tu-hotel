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

async function crearReserva(db: ReturnType<typeof admin>, hotelId: string, code: string) {
  const { data: guest } = await db
    .from("guests")
    .insert({
      hotel_id: hotelId,
      full_name: "QA Páginas Titular",
      email: `qa-paginas-${Date.now()}@demo.local`,
    })
    .select("id")
    .single();
  const { data: booking } = await db
    .from("bookings")
    .insert({
      hotel_id: hotelId,
      code,
      guest_id: guest!.id as string,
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
  return { guestId: guest!.id as string, bookingId: booking!.id as string, token: booking!.checkin_token as string };
}

test.describe("Portal multipágina (Paquete 26, M4)", () => {
  test("editor: 3 páginas, renombrar, mover páginas y bloques, borrar; portal: pestañas, URL y ancla #checkin", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, slug, settings, name")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const hotelName = hotel!.name as string;
    const origSettings = (hotel!.settings ?? {}) as Record<string, unknown>;

    let bookingId: string | null = null;
    let guestId: string | null = null;
    try {
      const restSettings = { ...origSettings };
      delete restSettings.guest_portal_layout;
      await db
        .from("hotels")
        .update({ settings: { ...restSettings, guest_companions_max: 6 } })
        .eq("id", hotelId);

      const creado = await crearReserva(db, hotelId, `QA-PAGINAS-${Date.now()}`);
      bookingId = creado.bookingId;
      guestId = creado.guestId;
      const stay = `/h/${slug}/mi-estadia/${creado.token}`;

      await mkdir(CAPTURAS, { recursive: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/portal`);
      const editor = page.getByTestId("guest-portal-editor");
      await expect(editor).toBeVisible({ timeout: 30_000 });
      const panel = page.getByTestId("portal-block-editor");
      const tabsWrap = page.getByTestId("portal-page-tab-wrap");

      const addTexto = async (titulo: string, cuerpo: string) => {
        await editor.getByRole("button", { name: /Agregar bloque/ }).click();
        await editor.getByRole("button", { name: /Texto y título/ }).click();
        await panel.getByLabel("Título (español)", { exact: true }).fill(titulo);
        await panel.getByLabel("Texto (español)", { exact: true }).fill(cuerpo);
      };
      const tabIds = () =>
        tabsWrap.evaluateAll((els) => els.map((e) => e.getAttribute("data-page-id")));
      const wrapDe = (nombre: string) =>
        page.locator('[data-testid="portal-page-tab-wrap"]', { hasText: nombre }).first();

      // Página 1: un texto propio.
      await addTexto("Bloque página uno", "Texto página uno QA");

      // Página 2 (Servicios QA) con su texto.
      await editor.getByRole("button", { name: "＋ Página" }).click();
      await editor.getByLabel("Nombre de la página (español)").fill("Servicios QA");
      await addTexto("Bloque servicios", "Texto servicios QA");

      // Página 3 (Qué hacer QA) con su texto.
      await editor.getByRole("button", { name: "＋ Página" }).click();
      await editor.getByLabel("Nombre de la página (español)").fill("Qué hacer QA");
      await addTexto("Bloque qué hacer", "Texto qué hacer QA");
      expect(await tabIds()).toEqual(["mi-estadia", "pagina-1", "pagina-2"]);

      // Mover páginas: Qué hacer va antes de Servicios y vuelve.
      await wrapDe("Qué hacer QA")
        .getByRole("button", { name: "Mover página Qué hacer QA a la izquierda" })
        .click();
      expect(await tabIds()).toEqual(["mi-estadia", "pagina-2", "pagina-1"]);
      await wrapDe("Qué hacer QA")
        .getByRole("button", { name: "Mover página Qué hacer QA a la derecha" })
        .click();
      expect(await tabIds()).toEqual(["mi-estadia", "pagina-1", "pagina-2"]);

      // Mover el bloque de Qué hacer a Servicios (queda en Servicios).
      await panel.getByLabel("Mover a otra página").selectOption({ label: "Servicios QA" });
      await expect(
        page.locator('[data-testid="portal-block-row"]', { hasText: "Bloque qué hacer" }),
      ).toBeVisible();

      // Mover el bloque check-in de la primera página a Servicios.
      await page.getByTestId("portal-page-tab").first().click();
      await page
        .locator('[data-testid="portal-block-row"][data-block-type="checkin"]')
        .getByRole("button", { name: "Editar bloque Check-in" })
        .click();
      await panel.getByLabel("Mover a otra página").selectOption({ label: "Servicios QA" });

      // La primera página no se borra; la tercera (ya vacía) sí, con confirmación.
      await expect(wrapDe("Mi estadía").getByRole("button", { name: /Borrar página/ })).toHaveCount(0);
      await wrapDe("Qué hacer QA").getByRole("button", { name: "Borrar página Qué hacer QA" }).click();
      await expect(page.getByTestId("portal-page-delete-confirm")).toContainText("No tiene bloques");
      await page.getByRole("button", { name: "Sí, borrar página" }).click();
      expect(await tabIds()).toEqual(["mi-estadia", "pagina-1"]);

      // Tercera página nueva para el portal final.
      await editor.getByRole("button", { name: "＋ Página" }).click();
      await editor.getByLabel("Nombre de la página (español)").fill("Qué hacer QA");
      await addTexto("Bloque final", "Texto final qué hacer QA");

      // Guardar: 3 páginas y un solo PIN (en la primera).
      await page.getByRole("button", { name: "Guardar diseño del portal" }).click();
      await expect(page.getByText("Diseño del portal guardado")).toBeVisible({ timeout: 30_000 });
      const { data: saved } = await db.from("hotels").select("settings").eq("id", hotelId).single();
      const layout = (saved!.settings as Record<string, unknown>).guest_portal_layout as {
        pages: Array<{ id: string; name_es: string; blocks: Array<{ type: string }> }>;
      };
      expect(layout.pages.map((p) => p.name_es)).toEqual(["Mi estadía", "Servicios QA", "Qué hacer QA"]);
      const pines = layout.pages.flatMap((p) => p.blocks).filter((b) => b.type === "pin");
      expect(pines).toHaveLength(1);
      expect(layout.pages[0].blocks.some((b) => b.type === "pin")).toBe(true);
      const serviciosId = layout.pages[1].id;

      // Portal: pestañas, navegación con URL compartible.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(stay);
      // Sin encabezado del sitio en el portal (17/12/2026): el nombre del
      // hotel va como texto chico en la franja de bienvenida (no como enlace)
      // y el idioma ES/EN vive ahí mismo.
      await expect(page.getByRole("banner")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "ES", exact: true })).toBeVisible();
      await expect(page.getByText(hotelName, { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("main").getByRole("link", { name: hotelName })).toHaveCount(0);
      await expect(page.getByTestId("portal-page-tabs")).toBeVisible();
      await expect(page.getByText("Texto página uno QA")).toBeVisible();
      await page.getByRole("link", { name: "Servicios QA" }).click();
      await expect(page).toHaveURL(new RegExp(`p=${serviciosId}`));
      await expect(page.getByText("Texto servicios QA")).toBeVisible();
      await expect(page.getByText("Texto qué hacer QA")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Check-in" })).toBeVisible();
      // M3: las demás páginas del sistema conservan el encabezado completo.
      await page.goto(`/h/${slug}/reservar`);
      await expect(page.getByRole("banner").getByRole("link", { name: "Reservar" })).toBeVisible();
      await page.goto(`${stay}?p=${serviciosId}`);
      await expect(page.getByText("Texto servicios QA")).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-paginas-390.png` });

      // Id inexistente: muestra la primera página.
      await page.goto(`${stay}?p=no-existe`);
      await expect(page.getByText("Texto página uno QA")).toBeVisible();

      // El ancla #checkin abre la página que contiene el bloque check-in.
      await page.goto(`${stay}#checkin`);
      await expect(page).toHaveURL(new RegExp(`p=${serviciosId}.*#checkin|#checkin`));
      await expect(page.getByRole("heading", { name: "Check-in" })).toBeVisible({ timeout: 20_000 });
      expect(page.url()).toContain(`p=${serviciosId}`);

      // El acompañante navega las mismas páginas, sin PIN.
      const creada = await anon().rpc("create_portal_companion", {
        p_titular_token: creado.token,
        p_label: "Grupo QA",
      });
      expect(creada.error).toBeNull();
      const companionToken = (creada.data as { token: string }).token;
      await page.goto(`/h/${slug}/mi-estadia/${companionToken}?p=${serviciosId}`);
      await expect(page.getByTestId("portal-page-tabs")).toBeVisible();
      await expect(page.getByText("Texto servicios QA")).toBeVisible();
      await expect(page.getByTestId("stay-pin")).toHaveCount(0);
    } finally {
      if (bookingId) {
        await db.from("guest_portal_companions").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });

  test("1 página sin menú; con 2 páginas las pestañas van en el idioma del huésped y el acompañante navega", async ({
    page,
  }) => {
    test.setTimeout(240_000);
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
      await db
        .from("hotels")
        .update({ settings: { ...restSettings, guest_companions_max: 6 } })
        .eq("id", hotelId);
      const creado = await crearReserva(db, hotelId, `QA-PAGINAS2-${Date.now()}`);
      bookingId = creado.bookingId;
      guestId = creado.guestId;
      const stay = `/h/${slug}/mi-estadia/${creado.token}`;

      // Sin layout guardado (1 página): no hay menú de páginas.
      await page.goto(stay);
      await expect(page.getByTestId("portal-page-tabs")).toHaveCount(0);

      // Layout de 2 páginas directo en settings.
      await db
        .from("hotels")
        .update({
          settings: {
            ...restSettings,
            guest_portal_layout: {
              v: 1,
              pages: [
                {
                  id: "mi-estadia",
                  name_es: "Mi estadía",
                  name_en: "My stay",
                  blocks: [
                    { id: "pin", type: "pin", visible: true, for_companions: false, title_es: "Código de cargo" },
                    { id: "t1", type: "texto", visible: true, for_companions: true, title_es: "Hola", body_es: "Texto página única QA" },
                  ],
                },
                {
                  id: "servicios",
                  name_es: "Servicios",
                  name_en: "Services",
                  blocks: [
                    { id: "t2", type: "texto", visible: true, for_companions: true, title_es: "Info", body_es: "Texto servicios QA" },
                  ],
                },
              ],
            },
          },
        })
        .eq("id", hotelId);

      await page.goto(stay);
      await expect(page.getByTestId("portal-page-tabs")).toBeVisible();
      await expect(page.getByText("Texto página única QA")).toBeVisible();

      // En inglés: pestañas con nombre en inglés y navegación por URL.
      await page.context().addCookies([
        { name: "lang", value: "en", url: "http://localhost:3100/" },
      ]);
      await page.goto(`${stay}?p=servicios`);
      await expect(page.getByRole("link", { name: "Services" })).toBeVisible();
      await expect(page.getByRole("link", { name: "My stay" })).toBeVisible();
      await expect(page.getByText("Texto servicios QA")).toBeVisible();

      // Acompañante: mismas pestañas, mismo contenido permitido, sin PIN.
      const creada = await anon().rpc("create_portal_companion", {
        p_titular_token: creado.token,
        p_label: "Grupo QA",
      });
      expect(creada.error).toBeNull();
      const companionToken = (creada.data as { token: string }).token;
      await page.goto(`/h/${slug}/mi-estadia/${companionToken}?p=servicios`);
      await expect(page.getByTestId("companion-banner")).toBeVisible();
      await expect(page.getByTestId("portal-page-tabs")).toBeVisible();
      await expect(page.getByText("Texto servicios QA")).toBeVisible();
      await page.goto(`/h/${slug}/mi-estadia/${companionToken}`);
      await expect(page.getByTestId("stay-pin")).toHaveCount(0);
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
