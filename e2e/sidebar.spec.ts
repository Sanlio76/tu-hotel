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
      page.getByRole("heading", { name: "Calendario" }),
    ).toBeVisible();

    const titleX = async () =>
      (await page.getByRole("heading", { name: "Calendario" }).boundingBox())
        ?.x ?? -1;

    // Arranca contraído (salvo preferencia previa de la corrida: contraer si hace falta).
    const contraer = page.getByRole("button", { name: "Contraer menú lateral" });
    if (await contraer.isVisible().catch(() => false)) {
      await contraer.click();
    }
    await expect.poll(titleX).toBeLessThan(210);

    // Expandir fijado: el contenido se corre (aside 260 + padding 24).
    await page.getByRole("button", { name: "Expandir menú lateral" }).click();
    await expect.poll(titleX).toBeGreaterThan(270);
    const asideBox = await page.locator("aside").boundingBox();
    expect(asideBox?.width).toBeGreaterThan(240);

    // Recargar: la cookie hace que el servidor ya renderice corrido (sin salto).
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Calendario" }),
    ).toBeVisible();
    await expect.poll(titleX).toBeGreaterThan(270);

    // Contraer: vuelve a su lugar.
    await page.getByRole("button", { name: "Contraer menú lateral" }).click();
    await expect.poll(titleX).toBeLessThan(210);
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
