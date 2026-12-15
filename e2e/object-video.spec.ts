import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const DEMO_HOTEL_ID = "7e4570a2-c6b2-483f-87eb-6e2305e337b0";

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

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

function fixtureSite() {
  return {
    theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
    canvas: {
      width: 1000,
      height: 1600,
      background: "#f8f4eb",
      objects: [
        {
          id: "qa-video-base",
          type: "text",
          x: 80,
          y: 80,
          w: 600,
          h: 60,
          text: "QA Video Base",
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

test.describe("elemento Video en el editor", () => {
  test("agrega un video, valida el enlace, publica y el sitio lo muestra con fachada", async ({ page }) => {
    test.setTimeout(150_000);
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(fixtureSite());
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.getByRole("link", { name: "Sitio web" }).click();
      await page.waitForURL(/\/website$/);
      await expect(page.getByRole("navigation", { name: "Paneles del editor" })).toBeVisible();

      // Agregar desde el riel: aparece el objeto video con su portada en el lienzo.
      const agregarButton = page
        .getByRole("navigation", { name: "Paneles del editor" })
        .getByRole("button", { name: "Agregar", exact: true });
      if ((await agregarButton.getAttribute("aria-pressed")) !== "true") await agregarButton.click();
      const agregar = page.getByRole("complementary", { name: "Agregar" });
      await agregar.getByRole("button", { name: "Video" }).click();
      const videoObj = page.locator('[data-canvas-object="video"]').first();
      await expect(videoObj).toBeVisible();
      await expect(page.getByTestId("video-cover-editor")).toBeVisible();

      // Enlace inválido: aviso claro y no se guarda nada.
      const enlace = page.getByLabel("Enlace de YouTube o Vimeo");
      await enlace.fill("https://example.com/no-es-video");
      await expect(page.getByText(/enlace válido de YouTube/)).toBeVisible();

      // Enlace válido de YouTube: portada en el lienzo y texto alternativo.
      await enlace.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      await expect(page.locator('[data-canvas-object="video"] img')).toHaveAttribute(
        "src",
        /i\.ytimg\.com\/vi\/dQw4w9WgXcQ/,
      );
      await page.getByLabel("Texto alternativo").fill("QA Video alt");

      await expect(page.getByTestId("save-status")).toHaveText(/Guardado/, { timeout: 15_000 });
      await page.getByRole("button", { name: "Publicar", exact: true }).click();
      await expect(page.getByText(/Publicado: lo que ves en el editor|Guardado y publicado/)).toBeVisible();

      // Público (celular): fachada con reproducir; al tocar, carga el reproductor.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/h/demo-giraldilla`);
      const reproducir = page.getByRole("button", { name: /Reproducir video: QA Video alt/ });
      await expect(reproducir.first()).toBeVisible();
      await reproducir.first().click();
      await expect(
        page.locator('iframe[src*="youtube-nocookie.com/embed/dQw4w9WgXcQ"]'),
      ).toBeVisible();

      // Escritorio: la misma fachada.
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.reload();
      await expect(page.getByRole("button", { name: /Reproducir video: QA Video alt/ }).first()).toBeVisible();
    } finally {
      await restoreWebsite(snapshot);
    }
  });
});
