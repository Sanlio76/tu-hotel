import { existsSync } from "node:fs";

import { devices, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Safari iPhone: position:relative en <tr> no contiene el enlace estirado
// (after:absolute inset-0), que termina cubriendo la pantalla. Las filas ya
// no usan ese truco: cada celda lleva su propio enlace en bloque.
test.use({ ...devices["iPhone 14"] });

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

test.describe("filas clicables en iPhone (WebKit)", () => {
  test("tocar la pestaña Tarifas cambia de pestaña y no abre una habitación; tocar una fila abre esa habitación", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;

    const { data: rooms } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("code", { ascending: true });
    expect((rooms ?? []).length).toBeGreaterThanOrEqual(2);
    const target = rooms![1]; // La segunda: no debe abrirse la primera.

    await login(page, DEMO.owner.email, DEMO.owner.password);
    // /dashboard redirige al Calendario apenas termina el login; sin esta
    // espera, el goto siguiente puede ser interrumpido por esa redirección.
    await page.waitForURL((url) => url.pathname.includes("/calendar"));
    await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);

    const tabs = page.getByRole("navigation", { name: "Alojamiento y tarifas" });
    await expect(tabs.getByRole("link", { name: /^Habitaciones \d+$/ })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Tocar la pestaña: cambia a Tarifas y no abre ninguna habitación.
    await tabs.getByRole("link", { name: /^Tarifas \d+$/ }).tap();
    await expect(page).toHaveURL(/tab=tarifas/);
    await expect(tabs.getByRole("link", { name: /^Tarifas \d+$/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(page.url()).not.toContain("edit=");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Volver a Habitaciones y tocar la tarjeta de la segunda habitación.
    await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);
    // En celular la lista son tarjetas (etapa 12): el enlace de la tarjeta
    // reemplaza al de la celda de la tabla. La verificación es la misma:
    // abre la habitación de ESA tarjeta, no la primera.
    const cardLink = page.getByRole("link", { name: `Habitación ${target.code}`, exact: true });
    await expect(cardLink).toBeVisible();
    await cardLink.tap();

    await expect(page).toHaveURL(new RegExp(`edit=${target.id}`));
    await expect(
      page.getByRole("dialog", { name: `Habitación ${target.code}` }),
    ).toBeVisible();
  });
});
