import { expect, test, type Page } from "@playwright/test";

import { DEMO, login } from "./helpers";

const QA_TEXT = `QA Editor P1.1 ${Date.now()}`;

async function canvasBox(page: Page) {
  const canvas = page.getByTestId("canvas-area");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("No se pudo medir el lienzo del editor.");
  return { box, canvas };
}

test.describe("editor del sitio", () => {
  test("guarda, publica, deshace, bloquea y renderiza el lienzo editado", async ({ page }) => {
    const { enrolledMfa } = await login(
      page,
      DEMO.owner.email,
      DEMO.owner.password,
    );
    // Contenido no es administrador: no se le exige 2FA.
    expect(enrolledMfa).toBe(false);

    await page.getByRole("link", { name: "Sitio web" }).click();
    await page.waitForURL(/\/website$/);
    await expect(page.getByText("Editor del sitio")).toBeVisible();

    let { box } = await canvasBox(page);

    // Crear un texto nuevo en una zona vacía del lienzo.
    await page.getByRole("button", { name: "T Texto" }).click();
    await page.mouse.click(box.x + 32, box.y + 300);

    const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
    await expect(inlineEditor).toBeVisible();
    await inlineEditor.fill(QA_TEXT);
    await page.keyboard.press("Tab");

    await expect(page.getByText("Sin publicar")).toBeVisible();
    const capa = page.getByRole("button", { name: `T ${QA_TEXT}`, exact: true });
    await expect(capa).toBeVisible();

    // Deshacer revierte el texto; rehacer lo recupera.
    await page.getByTitle("Deshacer (Ctrl+Z)").click();
    await expect(page.getByText(QA_TEXT)).toHaveCount(0);
    await page.getByTitle("Rehacer (Ctrl+Shift+Z)").click();
    await expect(page.getByText(QA_TEXT).first()).toBeVisible();

    // Bloquear evita que Supr borre el objeto; desbloquear lo libera.
    await capa.click();
    await page.getByRole("button", { name: `Bloquear ${QA_TEXT}` }).click();
    await expect(page.getByText(/Bloqueado: no se mueve ni se redimensiona/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Desbloquear ${QA_TEXT}` }),
    ).toBeVisible();

    await page.keyboard.press("Delete");
    await expect(capa).toBeVisible();

    await page.getByRole("button", { name: `Desbloquear ${QA_TEXT}` }).click();
    await expect(page.getByRole("button", { name: `Bloquear ${QA_TEXT}` })).toBeVisible();

    // Dibujar un trazo libre y entrar en modo nodos con doble clic.
    await page.getByRole("button", { name: "✒ Pluma" }).click();
    ({ box } = await canvasBox(page));
    await page.mouse.click(box.x + 250, box.y + 250);
    await page.mouse.click(box.x + 330, box.y + 300);
    await page.mouse.click(box.x + 410, box.y + 250);
    await page.getByRole("button", { name: "Terminar trazo" }).click();

    const trazo = page.locator('[data-canvas-object="path"]').first();
    await expect(trazo).toBeVisible();
    await trazo.dblclick();

    await expect(page.getByText(/Editando nodos/)).toBeVisible();
    await expect(page.getByText("3 nodos", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Listo" }).click();

    // El carrusel se agrega como objeto opcional y permite sumar fotos.
    await page.getByRole("button", { name: "+ Carrusel" }).click();
    await expect(page.getByText("Carrusel · 3 fotos", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "+ Agregar foto" }).click();
    await expect(page.getByText("Carrusel · 4 fotos", { exact: true })).toBeVisible();

    // La pestaña de vista previa se abre sin guardar y recibe el borrador en vivo.
    await page.getByLabel("Estilo del carrusel").selectOption("slide");
    const previewPromise = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Vista previa" }).click();
    const preview = await previewPromise;
    await expect(preview.getByText("En vivo", { exact: true })).toBeVisible();
    await expect(preview.getByText(QA_TEXT, { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(preview.locator('[data-carousel-variant="slide"]').filter({ visible: true })).toBeVisible();

    // Los cambios posteriores también viajan al preview sin guardar.
    await page.getByLabel("Estilo del carrusel").selectOption("fade");
    await expect(preview.locator('[data-carousel-variant="fade"]').filter({ visible: true })).toBeVisible();
    await page.getByLabel("Estilo del carrusel").selectOption("thumbnails");
    await expect(preview.locator('[data-carousel-variant="thumbnails"]').filter({ visible: true })).toBeVisible();
    await page.getByLabel("Estilo del carrusel").selectOption("slide");
    await expect(preview.locator('[data-carousel-variant="slide"]').filter({ visible: true })).toBeVisible();
    await preview.close();

    // Guardar y publicar exactamente lo que se ve en el editor.
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByText("Borrador guardado.")).toBeVisible();

    await page.getByRole("button", { name: "Publicar cambios" }).click();
    await expect(
      page.getByText(/Publicado: lo que ves en el editor|Guardado y publicado/),
    ).toBeVisible();
    await expect(page.getByText("Publicado", { exact: true })).toBeVisible();

    // El render público usa la versión publicada del lienzo.
    await page.goto("/h/demo-giraldilla");
    await expect(page.getByText(QA_TEXT, { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Galería de fotos" }).filter({ visible: true }),
    ).toHaveAttribute("data-carousel-variant", "slide");
  });

  test("el asistente local propone una mejora y se deshace", async ({ page }) => {
    await login(page, DEMO.owner.email, DEMO.owner.password);

    await page.getByRole("link", { name: "Sitio web" }).click();
    await page.waitForURL(/\/website$/);
    await expect(page.getByText("Editor del sitio")).toBeVisible();

    const { box } = await canvasBox(page);
    await page.getByRole("button", { name: "T Texto" }).click();
    await page.mouse.click(box.x + 40, box.y + 300);

    const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
    await expect(inlineEditor).toBeVisible();
    await inlineEditor.fill("  nuestras   habitaciones , con vista  ");
    await page.keyboard.press("Tab");

    await page.getByRole("button", { name: /Asistente IA/ }).click();
    await expect(page.getByText("Asistente local · sin conexión")).toBeVisible();

    await page.getByRole("button", { name: "Mejorar redacción" }).click();
    const propuesta = page.getByRole("region", { name: "Propuesta del asistente" });
    await expect(propuesta).toBeVisible();
    await expect(propuesta.getByText("Nuestras habitaciones, con vista.")).toBeVisible();

    await propuesta.getByRole("button", { name: "Aplicar propuesta" }).click();
    await expect(page.getByText(/Propuesta del asistente aplicada/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "T Nuestras habitaciones, con vista.", exact: true }),
    ).toBeVisible();

    // La propuesta entra al historial como un solo paso.
    await page.keyboard.press("Control+z");
    await expect(
      page.getByRole("button", { name: "T Nuestras habitaciones, con vista.", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: /T nuestras\s+habitaciones/ })).toBeVisible();
  });

  test("el botón Reservar lleva al formulario en escritorio y en celular", async ({ page }) => {
    await login(page, DEMO.owner.email, DEMO.owner.password);

    await page.getByRole("link", { name: "Sitio web" }).click();
    await page.waitForURL(/\/website$/);
    await expect(page.getByText("Editor del sitio")).toBeVisible();

    // Botón nuevo: acción reserve por defecto, ancla al widget de reserva.
    await page.getByRole("button", { name: "+ Botón", exact: true }).click();
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByText("Borrador guardado.")).toBeVisible();
    await page.getByRole("button", { name: "Publicar cambios" }).click();
    await expect(
      page.getByText(/Publicado: lo que ves en el editor|Guardado y publicado/),
    ).toBeVisible();

    // Escritorio: el clic scrollea el widget visible a la pantalla.
    await page.goto("/h/demo-giraldilla");
    const desktopButton = page
      .locator('a[href="#site-booking"]')
      .filter({ visible: true })
      .first();
    await desktopButton.click();
    await expect(page.locator("#site-booking-desktop")).toBeInViewport();

    // Celular 390 px: mismo clic, pero contra la rama móvil (ids únicos).
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/h/demo-giraldilla");
    const mobileButton = page
      .locator('a[href="#site-booking"]')
      .filter({ visible: true })
      .first();
    await mobileButton.click();
    await expect(page.locator("#site-booking-mobile")).toBeInViewport();
  });
});
