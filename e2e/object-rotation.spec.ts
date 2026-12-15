import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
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
          id: "qa-giro",
          type: "text",
          x: 120,
          y: 120,
          w: 340,
          h: 80,
          text: "QA Giro",
          fontSize: 32,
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

async function openEditor(page: Page) {
  await page.getByRole("link", { name: "Sitio web" }).click();
  await page.waitForURL(/\/website$/);
  await expect(page.getByRole("navigation", { name: "Paneles del editor" })).toBeVisible();
}

test.describe("giro de objetos en el editor", () => {
  test("manija, campo y deshacer giran el objeto; el sitio público lo muestra igual", async ({ page }) => {
    test.setTimeout(150_000);
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(fixtureSite());
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);

      const canvas = page.getByTestId("canvas-area");
      await canvas.scrollIntoViewIfNeeded();
      await canvas.locator('[data-canvas-object="text"]').first().click();

      const handle = page.getByTestId("rotation-handle");
      await expect(handle).toBeVisible();

      // Panel: Posición y tamaño (plegado por defecto para textos) y campo Giro.
      await page.getByText("Posición y tamaño").click();
      const giro = page.getByLabel(/Giro \(°\)/);
      await expect(giro).toBeVisible();
      await expect(giro).toHaveValue("0");

      // Campo numérico: 30° y el objeto se dibuja girado en el lienzo.
      await giro.fill("30");
      await giro.blur();
      const objeto = canvas.locator('[data-canvas-object="text"]').first();
      await expect(objeto).toHaveCSS("transform", /matrix\(0\.866025, 0\.5, -0\.5, 0\.866025/);

      // Deshacer/rehacer incluye el giro.
      await page.getByTitle("Deshacer (Ctrl+Z)").click();
      await expect(giro).toHaveValue("0");
      await page.getByTitle("Rehacer (Ctrl+Shift+Z)").click();
      await expect(giro).toHaveValue("30");

      // Manija con Mayús: gira de a 15°; hacia la derecha del centro = 90°.
      const caja = await objeto.boundingBox();
      const manija = await handle.boundingBox();
      if (!caja || !manija) throw new Error("No se pudieron medir el objeto ni la manija.");
      const cx = caja.x + caja.width / 2;
      const cy = caja.y + caja.height / 2;
      await page.keyboard.down("Shift");
      await page.mouse.move(manija.x + manija.width / 2, manija.y + manija.height / 2);
      await page.mouse.down();
      await page.mouse.move(cx + 120, cy, { steps: 8 });
      await page.mouse.up();
      await page.keyboard.up("Shift");
      await expect(giro).toHaveValue("90");

      // Doble clic en la manija vuelve a 0°.
      await handle.dblclick();
      await expect(giro).toHaveValue("0");

      // Dejarlo en 30°, guardar y publicar.
      await giro.fill("30");
      await giro.blur();
      await expect(page.getByTestId("save-status")).toHaveText(/Guardado/, { timeout: 15_000 });
      await page.getByRole("button", { name: "Publicar", exact: true }).click();
      await expect(page.getByText(/Publicado: lo que ves en el editor|Guardado y publicado/)).toBeVisible();

      // El sitio público lo dibuja igual que el editor.
      await page.goto(`/h/demo-giraldilla`);
      await expect(page.getByText("QA Giro", { exact: true }).first()).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() =>
            Array.from(document.querySelectorAll("div")).some((el) =>
              el.style.transform.includes("rotate(30deg)"),
            ),
          ),
        )
        .toBe(true);
    } finally {
      await restoreWebsite(snapshot);
    }
  });
});
