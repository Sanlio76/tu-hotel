import { expect, test } from "@playwright/test";

import { DEMO, login } from "./helpers";

test.describe("menú lateral (1440 px)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("siempre abierto: el contenido arranca corrido y se mantiene al recargar", async ({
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

    // Menú nuevo (22/12/2026): sin barra verde y siempre abierto (260 px),
    // sin botones de contraer/expandir.
    await expect.poll(titleX).toBeGreaterThan(270);
    const asideBox = await page.locator("aside").boundingBox();
    expect(asideBox?.width).toBeGreaterThan(240);
    await expect(page.getByRole("link", { name: "Reservas" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /menú lateral/ }),
    ).toHaveCount(0);

    // Recargar: sigue corrido, sin salto.
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Calendario" }),
    ).toBeVisible();
    await expect.poll(titleX).toBeGreaterThan(270);
  });
});
