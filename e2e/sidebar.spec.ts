import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

test.describe("menú lateral (1440 px)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("expandir corre el contenido; al recargar no hay salto; contraer lo devuelve", async ({
    page,
  }) => {
    const { enrolledMfa } = await login(
      page,
      DEMO.owner.email,
      DEMO.owner.password,
    );
    expect(enrolledMfa).toBe(false);
    await expect(
      page.getByRole("heading", { name: /^Hola,/ }),
    ).toBeVisible();

    const titleX = async () =>
      (await page.getByRole("heading", { name: /^Hola,/ }).boundingBox())
        ?.x ?? -1;

    const aside = page.locator("aside[data-app-sidebar]");
    const asideWidth = async () => (await aside.boundingBox())?.width ?? -1;
    const blurAsideFocus = () =>
      page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    // Arranca contraído (salvo preferencia previa de la corrida: contraer si hace falta),
    // con el mouse lejos del lateral y el foco fuera de la barra.
    await page.mouse.move(720, 450);
    const contraer = page.getByRole("button", { name: "Contraer menú lateral" });
    if (await contraer.isVisible().catch(() => false)) {
      await contraer.click();
    }
    await blurAsideFocus();
    // Inicio centra su columna (max-w-4xl): el título no nace pegado al borde,
    // lo que se mide es elcorrimiento al expandir/contraer el lateral.
    await expect.poll(titleX).toBeLessThan(340);
    await expect.poll(asideWidth).toBeLessThan(80);

    // Hover: expande temporal a 260 sin correr el contenido; al salir el mouse vuelve a 64.
    await page.mouse.move(40, 300);
    await expect.poll(asideWidth).toBeGreaterThan(240);
    await page.mouse.move(720, 450);
    await expect.poll(asideWidth).toBeLessThan(80);

    // Expandir fijado: el contenido se corre (aside 260 + padding 24).
    await page.getByRole("button", { name: "Expandir menú lateral" }).click();
    await expect.poll(titleX).toBeGreaterThan(380);
    // Regresión (8.370): fijado sigue en 260 sin hover ni foco adentro.
    await page.mouse.move(720, 450);
    await blurAsideFocus();
    await expect.poll(asideWidth).toBeGreaterThan(240);

    // Recargar: la cookie hace que el servidor ya renderice corrido (sin salto).
    await page.reload();
    await expect(
      page.getByRole("heading", { name: /^Hola,/ }),
    ).toBeVisible();
    await expect.poll(titleX).toBeGreaterThan(380);
    await expect.poll(asideWidth).toBeGreaterThan(240);

    // Contraer: el contenido vuelve (el padding ya no acompaña), pero el foco
    // que queda en el botón mantiene el aside ancho CON los nombres visibles;
    // al salir el foco y el mouse, vuelve a 64.
    await page.getByRole("button", { name: "Contraer menú lateral" }).click();
    await expect.poll(titleX).toBeLessThan(340);
    await expect.poll(asideWidth).toBeGreaterThan(240);
    await expect(aside.getByText("Calendario", { exact: true })).toBeVisible();
    await page.mouse.move(720, 450);
    await blurAsideFocus();
    await expect.poll(asideWidth).toBeLessThan(80);
  });
});

test.describe("menú móvil (390 px)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("se cierra al navegar a Avisos y al elegir la página actual", async ({
    page,
  }) => {
    await login(page, DEMO.owner.email, DEMO.owner.password);
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id;
    await page.goto(`/dashboard/${hotelId}/reception`);

    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(page.getByRole("dialog", { name: "Menú" })).toBeVisible();
    await page.getByRole("link", { name: /Avisos/ }).click();
    await expect(page).toHaveURL(/\/dashboard\/notifications/);
    await expect(page.getByRole("dialog", { name: "Menú" })).toHaveCount(0);

    // Elegir la página actual también cierra el menú.
    await page.goto(`/dashboard/${hotelId}/reception`);
    await page.getByRole("button", { name: "Abrir menú" }).click();
    await expect(page.getByRole("dialog", { name: "Menú" })).toBeVisible();
    await page.getByRole("link", { name: "Recepción", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Menú" })).toHaveCount(0);
  });
});
