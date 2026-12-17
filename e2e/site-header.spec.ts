import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const DEMO_HOTEL_ID = "7e4570a2-c6b2-483f-87eb-6e2305e337b0";
const DEMO_SLUG = "demo-giraldilla";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

/** Copia el borrador/publicado del sitio demo para restaurarlo al terminar. */
async function snapshotWebsite() {
  const { data, error } = await serviceClient()
    .from("website_content")
    .select("draft, published")
    .eq("hotel_id", DEMO_HOTEL_ID)
    .single();
  if (error) throw new Error(`No se pudo guardar el sitio de la demo: ${error.message}`);
  return data as { draft: unknown; published: unknown };
}

async function restoreWebsite(snapshot: { draft: unknown; published: unknown }) {
  const { error } = await serviceClient()
    .from("website_content")
    .update({ draft: snapshot.draft, published: snapshot.published })
    .eq("hotel_id", DEMO_HOTEL_ID);
  if (error) throw new Error(`No se pudo restaurar el sitio de la demo: ${error.message}`);
}

/** Sitio mínimo de prueba: un solo texto, sin botones propios. */
function fixtureSite() {
  return {
    theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
    canvas: {
      width: 1000,
      height: 1600,
      background: "#f8f4eb",
      objects: [
        {
          id: "qa-encabezado",
          type: "text",
          x: 80,
          y: 80,
          w: 600,
          h: 60,
          text: "QA Encabezado",
          fontSize: 28,
          color: "#22302c",
        },
      ],
    },
  };
}

async function setDraft(draft: unknown) {
  const { error } = await serviceClient()
    .from("website_content")
    .update({ draft })
    .eq("hotel_id", DEMO_HOTEL_ID);
  if (error) throw new Error(`No se pudo preparar el sitio de prueba: ${error.message}`);
}

/** Abre un panel del riel izquierdo del editor. */
async function openRail(page: Page, name: string) {
  const button = page
    .getByRole("navigation", { name: "Paneles del editor" })
    .getByRole("button", { name, exact: true });
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
  return page.getByRole("complementary", { name, exact: true });
}

test.describe("encabezado del sitio público", () => {
  test("apagado en el editor no aparece en la página del hotel y sí en /reservar", async ({ page }) => {
    test.setTimeout(120_000);
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(fixtureSite());
      await login(page, DEMO.owner.email, DEMO.owner.password);

      await page.getByRole("link", { name: "Sitio web" }).click();
      await page.waitForURL(/\/website$/);
      await expect(page.getByRole("navigation", { name: "Paneles del editor" })).toBeVisible();

      const estilo = await openRail(page, "Estilo");
      const mostrar = estilo.getByRole("checkbox", { name: /Mostrar el encabezado del sitio/ });
      await expect(mostrar).toBeChecked(); // por defecto está encendido
      await mostrar.uncheck();
      await expect(mostrar).not.toBeChecked();
      await expect(page.getByTestId("save-status")).toHaveText(/Guardado/, { timeout: 15_000 });

      await page.getByRole("button", { name: "Publicar", exact: true }).click();
      await expect(page.getByText(/Publicado: lo que ves en el editor|Guardado y publicado/)).toBeVisible();

      // Página del hotel (editor): sin encabezado.
      await page.goto(`/h/${DEMO_SLUG}`);
      await expect(page.getByText("QA Encabezado", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("banner")).toHaveCount(0);
      await expect(page.locator('a[href$="/reservar"]')).toHaveCount(0);

      // Página del sistema: el encabezado se mantiene.
      await page.goto(`/h/${DEMO_SLUG}/reservar`);
      await expect(page.getByRole("banner")).toBeVisible();
      await expect(page.getByRole("banner").getByRole("link", { name: "Reservar" })).toBeVisible();
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("el portal del huésped no lleva encabezado del sitio; el idioma vive en la franja", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const db = serviceClient();
    const today = new Date();
    const out = new Date(today);
    out.setDate(out.getDate() + 2);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    let guestId: string | null = null;
    let bookingId: string | null = null;
    try {
      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: DEMO_HOTEL_ID,
          full_name: "QA Portal Encabezado",
          email: `qa-portal-enc-${Date.now()}@example.test`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking, error: bookingError } = await db
        .from("bookings")
        .insert({
          hotel_id: DEMO_HOTEL_ID,
          code: `QA-PORTAL-ENC-${Date.now()}`,
          guest_id: guestId,
          check_in: iso(today),
          check_out: iso(out),
          status: "confirmed",
          total_cents: 100000,
          adults: 1,
          children: 0,
        })
        .select("id, checkin_token")
        .single();
      if (bookingError) throw new Error(`No se pudo crear la reserva QA: ${bookingError.message}`);
      bookingId = booking!.id as string;
      await db.from("booking_guests").insert({
        hotel_id: DEMO_HOTEL_ID,
        booking_id: bookingId,
        position: 1,
        full_name: "ELIAS QA",
      });

      await page.context().addCookies([{ name: "lang", value: "es", url: "http://localhost:3100/" }]);
      await page.goto(`/h/${DEMO_SLUG}/mi-estadia/${booking!.checkin_token}`);
      // Sin encabezado del sitio (banner) en el portal…
      await expect(page.getByRole("banner")).toHaveCount(0);
      // …y el saludo normaliza el nombre («ELIAS» → «Elias»).
      await expect(page.getByRole("heading", { name: "Hola, Elias" })).toBeVisible();
      // El idioma se cambia desde la franja verde.
      const hero = page.locator("section", {
        has: page.getByRole("heading", { name: "Hola, Elias" }),
      });
      await hero.getByRole("button", { name: "EN", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Hello, Elias" })).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      if (bookingId) {
        await db.from("booking_guests").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
    }
  });
});
