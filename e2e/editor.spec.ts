import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const DEMO_HOTEL_ID = "7e4570a2-c6b2-483f-87eb-6e2305e337b0";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

/** Copia el borrador/publicado del sitio para no dejar la demo modificada. */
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

/** Sitio de prueba fijo: tres textos y un botón, para no depender de la demo. */
function fixtureSite() {
  const text = (id: string, y: number, label: string) => ({
    id,
    type: "text",
    x: 80,
    y,
    w: 600,
    h: 60,
    text: label,
    fontSize: 28,
    color: "#22302c",
  });
  return {
    theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
    canvas: {
      width: 1000,
      height: 1600,
      background: "#f8f4eb",
      objects: [
        text("qa-a", 80, "QA A"),
        text("qa-b", 220, "QA B"),
        text("qa-c", 360, "QA C"),
        { id: "qa-btn", type: "button", x: 80, y: 500, w: 240, h: 56, label: "Reservar", action: "reserve" },
      ],
    },
  };
}

/** Sitio para selección múltiple: visibles, uno oculto y uno bloqueado. */
function sitioSeleccion() {
  const texto = (id: string, y: number, label: string, extra: Record<string, unknown> = {}) => ({
    id,
    type: "text",
    x: 80,
    y,
    w: 400,
    h: 60,
    text: label,
    fontSize: 28,
    color: "#22302c",
    ...extra,
  });
  return {
    theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
    canvas: {
      width: 1000,
      height: 1600,
      background: "#f8f4eb",
      objects: [
        texto("qa-visible", 80, "QA Visible"),
        texto("qa-oculto", 220, "QA Oculto", { hidden: true }),
        texto("qa-bloqueado", 360, "QA Bloqueado", { locked: true }),
        texto("qa-visible-2", 500, "QA Visible Dos"),
      ],
    },
  };
}

/** Sitio con dos textos agrupados. */
function sitioGrupo() {
  const tema = sitioSeleccion();
  return {
    ...tema,
    canvas: {
      ...tema.canvas,
      objects: [
        { id: "qa-g1", type: "text", x: 80, y: 80, w: 400, h: 60, text: "QA Grupo Uno", fontSize: 28, color: "#22302c", groupId: "qa-grupo" },
        { id: "qa-g2", type: "text", x: 80, y: 220, w: 400, h: 60, text: "QA Grupo Dos", fontSize: 28, color: "#22302c", groupId: "qa-grupo" },
      ],
    },
  };
}

async function setDraft(draft: unknown) {
  const { error } = await serviceClient().from("website_content").update({ draft }).eq("hotel_id", DEMO_HOTEL_ID);
  if (error) throw new Error(`No se pudo preparar el sitio de prueba: ${error.message}`);
}

const QA_TEXT = `QA Editor P1.1 ${Date.now()}`;

/** Entra al editor a pantalla completa desde el menú del panel. */
async function openEditor(page: Page) {
  await page.getByRole("link", { name: "Sitio web" }).click();
  await page.waitForURL(/\/website$/);
  await expect(page.getByRole("navigation", { name: "Paneles del editor" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publicar", exact: true })).toBeVisible();
}

/** Abre un panel del riel izquierdo (Agregar, Capas, Páginas, Estilo, Asistente). */
async function openRail(page: Page, name: string) {
  const button = page.getByRole("navigation", { name: "Paneles del editor" }).getByRole("button", { name, exact: true });
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
  return page.getByRole("complementary", { name, exact: true });
}

/** Abre una pestaña del panel de propiedades (Contenido / Diseño / Disposición). */
async function abrirPestana(page: Page, nombre: "Contenido" | "Diseño" | "Disposición") {
  await page.getByRole("tab", { name: nombre, exact: true }).click();
}

/** Agrega un elemento desde el panel «Agregar». */
async function addFromRail(page: Page, name: string) {
  const panel = await openRail(page, "Agregar");
  await panel.getByRole("button", { name, exact: true }).click();
}

/** Herramienta de la barra flotante del lienzo. */
function tool(page: Page, name: string) {
  return page.getByRole("toolbar", { name: "Herramientas del lienzo" }).getByRole("button", { name, exact: true });
}

/** Publica y espera la confirmación. */
async function publish(page: Page) {
  await page.getByRole("button", { name: "Publicar", exact: true }).click();
  await expect(page.getByText(/Publicado: lo que ves en el editor|Guardado y publicado/)).toBeVisible();
}

async function canvasBox(page: Page) {
  const canvas = page.getByTestId("canvas-area");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  await canvas.evaluate((el) => el.scrollIntoView({ block: "start", inline: "nearest" }));
  const box = await canvas.boundingBox();
  if (!box) throw new Error("No se pudo medir el lienzo del editor.");
  return { box, canvas };
}

test.describe("editor del sitio", () => {
  test("guarda, publica, deshace, bloquea y renderiza el lienzo editado", async ({ page }) => {
    // La demo vuelve a como estaba, pase lo que pase.
    const snapshot = await snapshotWebsite();
    try {
      const { enrolledMfa } = await login(
        page,
        DEMO.owner.email,
        DEMO.owner.password,
      );
      // Contenido no es administrador: no se le exige 2FA.
      expect(enrolledMfa).toBe(false);

      await openEditor(page);

      let { box } = await canvasBox(page);

      // Crear un texto nuevo en una zona vacía del lienzo (herramienta de la barra flotante).
      await tool(page, "Texto").click();
      await page.mouse.click(box.x + 32, box.y + 80);

      const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
      await expect(inlineEditor).toBeVisible();
      await inlineEditor.fill(QA_TEXT);
      await page.keyboard.press("Tab");

      await expect(page.getByText("Sin publicar")).toBeVisible();
      await openRail(page, "Capas");
      const capa = page.getByRole("button", { name: QA_TEXT, exact: true });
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

      // Dibujar una curva con la pluma: al terminar, queda en edición de nodos
      // con los puntos visibles y el último elegido.
      await tool(page, "Pluma").click();
      ({ box } = await canvasBox(page));
      await page.mouse.move(box.x + 120, box.y + 60);
      await page.mouse.down();
      await page.mouse.move(box.x + 160, box.y + 110, { steps: 5 });
      await page.mouse.up();
      await page.mouse.click(box.x + 200, box.y + 110);
      await page.mouse.click(box.x + 280, box.y + 60);
      await page.getByRole("button", { name: "Terminar trazo" }).click();

      const trazo = page.locator('[data-canvas-object="path"]').first();
      await expect(trazo).toBeVisible();
      await expect(page.getByText(/Editando nodos/)).toBeVisible();
      await expect(page.getByText(/Nodo 3 de 3/)).toBeVisible();
      const nodes = page.getByTestId("path-node");
      await expect(nodes).toHaveCount(3);

      // Mover el último punto cambia el trazo.
      const dBefore = await trazo.locator("path").getAttribute("d");
      const lastNode = await nodes.nth(2).boundingBox();
      if (!lastNode) throw new Error("No se pudo medir el último nodo del trazo.");
      await page.mouse.move(lastNode.x + lastNode.width / 2, lastNode.y + lastNode.height / 2);
      await page.mouse.down();
      await page.mouse.move(lastNode.x + 45, lastNode.y + 35, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => trazo.locator("path").getAttribute("d")).not.toBe(dBefore);

      // Al salir y reseleccionar, los puntos se ven y «Editar puntos» reentra sin doble clic.
      await page.getByRole("button", { name: "Listo" }).click();
      await expect(page.getByText(/Editando nodos/)).toHaveCount(0);
      await trazo.click();
      await expect(nodes).toHaveCount(3);
      await page
        .getByTestId("selection-toolbar")
        .getByRole("button", { name: "Editar puntos" })
        .click();
      await expect(page.getByText(/Editando nodos/)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByText(/Editando nodos/)).toHaveCount(0);

      // El carrusel se agrega como objeto opcional y permite sumar fotos.
      await addFromRail(page, "Carrusel");
      await openRail(page, "Capas");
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

      // El borrador se guarda solo; publicar sube exactamente lo que se ve en el editor.
      await expect(page.getByTestId("save-status")).toHaveText(/Guardado/, { timeout: 15_000 });
      await publish(page);
      await expect(page.getByText("Publicado", { exact: true })).toBeVisible();

      // El render público usa la versión publicada del lienzo.
      await page.goto("/h/demo-giraldilla");
      await expect(page.getByText(QA_TEXT, { exact: true }).filter({ visible: true })).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Galería de fotos" }).filter({ visible: true }),
      ).toHaveAttribute("data-carousel-variant", "slide");
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("el asistente local propone una mejora y se deshace", async ({ page }) => {
    // La demo vuelve a como estaba, pase lo que pase.
    const snapshot = await snapshotWebsite();
    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);

      await openEditor(page);

      const { box } = await canvasBox(page);
      await tool(page, "Texto").click();
      await page.mouse.click(box.x + 40, box.y + 80);

      const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
      await expect(inlineEditor).toBeVisible();
      await inlineEditor.fill("  nuestras   habitaciones , con vista  ");
      await page.keyboard.press("Tab");

      await openRail(page, "Asistente");
      await expect(page.getByText("Asistente local · sin conexión")).toBeVisible();

      await page.getByRole("button", { name: "Mejorar redacción" }).click();
      const propuesta = page.getByRole("region", { name: "Propuesta del asistente" });
      await expect(propuesta).toBeVisible();
      await expect(propuesta.getByText("Nuestras habitaciones, con vista.")).toBeVisible();

      await propuesta.getByRole("button", { name: "Aplicar propuesta" }).click();
      await expect(page.getByText(/Propuesta del asistente aplicada/)).toBeVisible();
      await openRail(page, "Capas");
      await expect(
        page.getByRole("button", { name: "Nuestras habitaciones, con vista.", exact: true }),
      ).toBeVisible();

      // La propuesta entra al historial como un solo paso.
      await page.keyboard.press("Control+z");
      await expect(
        page.getByRole("button", { name: "Nuestras habitaciones, con vista.", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /^nuestras\s+habitaciones\s+,\s+con vista$/i }),
      ).toBeVisible();
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("el botón Reservar lleva al formulario en escritorio y en celular", async ({ page }) => {
    // La demo vuelve a como estaba, pase lo que pase.
    const snapshot = await snapshotWebsite();
    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);

      await openEditor(page);

      // Botón nuevo: acción reserve por defecto, ancla al widget de reserva.
      await addFromRail(page, "Botón");
      await publish(page);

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
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("tres páginas: enlaces públicos, selección por área, redimensión y copiar/pegar", async ({ page }) => {
    const stamp = Date.now();
    const snapshot = await snapshotWebsite();

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);

      // Sitio de varias páginas con menú.
      await (await openRail(page, "Páginas")).getByLabel("Tipo de sitio").selectOption("multi");
      await expect(page.getByRole("button", { name: "+ Página", exact: true })).toBeVisible();

      await page.getByRole("button", { name: "+ Página", exact: true }).click();
      await page.getByRole("button", { name: "+ Página", exact: true }).click();
      await expect(page.getByRole("button", { name: "Página 3", exact: true })).toBeVisible();

      // Volver al inicio y cargar una imagen con enlace a la página 2.
      await page.getByTitle("inicio · página de inicio").click();
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      );
      await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
        name: "qa-enlace.png",
        mimeType: "image/png",
        buffer: png,
      });
      await expect(page.getByText("Imagen subida.")).toBeVisible();
      // La descripción es obligatoria para publicar (Paquete 19, Fase B).
      await page.getByPlaceholder("Ej.: Habitación doble con vista a la laguna").fill("Foto de prueba enlazada");
      await expect(page.locator('[data-canvas-object="image"]').filter({ visible: true }).first()).toBeVisible();

      await page.locator("summary", { hasText: "Enlace" }).click();
      const actionSelect = page.getByRole("combobox", { name: "Acción", exact: true });
      await actionSelect.selectOption("page");
      await page.getByRole("combobox", { name: "Página destino", exact: true }).selectOption("pagina-2");
      await expect(page.locator("[data-object-link-indicator]")).toHaveCount(1);

      // Botón a WhatsApp en la página de inicio.
      await addFromRail(page, "Botón");
      await page.getByRole("combobox", { name: "Acción", exact: true }).selectOption("whatsapp");
      await page.getByRole("textbox", { name: /Número de WhatsApp/ }).fill("5491134567890");

      // Página 3: textos, selección por área, redimensión y copiar/pegar.
      await page.getByLabel("Página que se edita").selectOption({ label: "Página 3" });
      let { box } = await canvasBox(page);

      for (const [offset, text] of [
        [60, `QA Uno ${stamp}`],
        [150, `QA Dos ${stamp}`],
      ] as Array<[number, string]>) {
        await tool(page, "Texto").click();
        await page.mouse.click(box.x + 40, box.y + offset);
        const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
        await expect(inlineEditor).toBeVisible();
        await inlineEditor.fill(text);
        await page.keyboard.press("Tab");
      }

      await tool(page, "Mover").click();
      ({ box } = await canvasBox(page));
      await page.mouse.move(box.x + 3, box.y + 3);
      await page.mouse.down();
      await page.mouse.move(
        box.x + Math.min(box.width - 5, 500),
        box.y + Math.min(box.height - 5, 220),
        { steps: 8 },
      );
      await expect(page.getByTestId("marquee")).toBeVisible();
      await page.mouse.up();
      await expect(page.getByText("2 objetos seleccionados", { exact: true })).toBeVisible();

      // Redimensión con el punto inferior derecho.
      await page.mouse.click(box.x + 3, box.y + 3);
      const textObject = page
        .locator('[data-canvas-object="text"]')
        .filter({ hasText: `QA Uno ${stamp}` });
      await textObject.click();
      const before = await textObject.boundingBox();
      if (!before) throw new Error("No se pudo medir el texto antes de redimensionar.");
      const handle = page.locator('[data-resize-handle="se"]');
      await expect(handle).toBeVisible();
      const handleBox = await handle.boundingBox();
      if (!handleBox) throw new Error("No se pudo medir el punto de redimensión.");
      await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(handleBox.x + 50, handleBox.y + 35, { steps: 6 });
      await page.mouse.up();
      const after = await textObject.boundingBox();
      if (!after) throw new Error("No se pudo medir el texto después de redimensionar.");
      expect(after.width).toBeGreaterThan(before.width + 20);

      // Copiar en la página 3 y pegar en la página 2 sin guardar antes.
      await page.keyboard.press("Control+c");
      await page.getByLabel("Página que se edita").selectOption({ label: "Página 2" });
      await page.keyboard.press("Control+v");
      await expect(
        page.locator('[data-canvas-object="text"]').filter({ hasText: `QA Uno ${stamp}` }),
      ).toHaveCount(1);

      await publish(page);

      // Público: menú de tres páginas, imagen enlazada y botón a WhatsApp.
      await page.goto("/h/demo-giraldilla");
      await expect(page.getByRole("link", { name: "Página 2", exact: true })).toBeVisible();

      const imageLink = page
        .locator("a[data-object-link]")
        .filter({ visible: true })
        .first();
      await expect(imageLink).toHaveAttribute("href", "/h/demo-giraldilla/pagina-2");
      await imageLink.click();
      await expect(page).toHaveURL(/\/h\/demo-giraldilla\/pagina-2$/);

      await page.goto("/h/demo-giraldilla");
      const whatsapp = page
        .locator('a[href="https://wa.me/5491134567890"]')
        .filter({ visible: true })
        .first();
      await expect(whatsapp).toBeVisible();
      await expect(whatsapp).toHaveAttribute("target", "_blank");
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("guardado automático: estados, sin conexión, reintento, recarga y publicar", async ({ page, context }) => {
    // Espera el reintento sin conexión, una recarga y una publicación: más que los 30 s por defecto.
    test.setTimeout(90_000);
    const snapshot = await snapshotWebsite();
    const texto = `QA Autoguardado ${Date.now()}`;
    const estado = page.getByTestId("save-status");

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);
      // Ya no hay botón «Guardar borrador».
      await expect(page.getByRole("button", { name: "Guardar borrador" })).toHaveCount(0);

      const { box } = await canvasBox(page);
      await tool(page, "Texto").click();
      await page.mouse.click(box.x + 36, box.y + 90);
      const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
      await expect(inlineEditor).toBeVisible();
      await inlineEditor.fill(texto);
      await page.keyboard.press("Tab");

      // Sin tocar nada, el borrador se guarda solo.
      await expect(estado).toHaveText(/✓ Guardado/, { timeout: 15_000 });

      // Sin conexión: avisa y reintenta solo al volver la red.
      await context.setOffline(true);
      await openRail(page, "Capas");
      await page.getByRole("button", { name: texto, exact: true }).click();
      await page.getByRole("button", { name: "Negrita" }).first().click();
      await expect(estado).toHaveText("Sin conexión: se reintenta", { timeout: 15_000 });
      await context.setOffline(false);
      await expect(estado).toHaveText(/✓ Guardado/, { timeout: 20_000 });

      // Al recargar, el borrador sigue ahí; el sitio público todavía no lo muestra.
      await page.reload();
      await expect(page.getByTestId("canvas-area").getByText(texto)).toBeVisible();
      await page.goto("/h/demo-giraldilla");
      await expect(page.getByText(texto, { exact: true })).toHaveCount(0);

      // Publicar lo pasa a la web.
      await page.goBack();
      await expect(page.getByTestId("canvas-area").getByText(texto)).toBeVisible();
      await publish(page);
      await page.goto("/h/demo-giraldilla");
      await expect(page.getByText(texto, { exact: true }).filter({ visible: true })).toBeVisible();
    } finally {
      await context.setOffline(false);
      await restoreWebsite(snapshot);
    }
  });

  test("panel por tipo: estilos de texto, aspecto y acción del botón, descripción obligatoria", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    const stamp = Date.now();
    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);
      // Sin selección, el panel muestra el estilo del sitio.
      await expect(page.getByText("Estilo del sitio", { exact: true }).first()).toBeVisible();

      // Texto: estilo «Título» y color del tema a un toque.
      const { box } = await canvasBox(page);
      await tool(page, "Texto").click();
      await page.mouse.click(box.x + 40, box.y + 110);
      const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
      await inlineEditor.fill(`QA Estilos ${stamp}`);
      await page.keyboard.press("Tab");
      await openRail(page, "Capas");
      await page.getByRole("button", { name: `QA Estilos ${stamp}`, exact: true }).click();
      const estilo = page.getByRole("group", { name: "Estilo", exact: true });
      await estilo.getByRole("button", { name: "Título", exact: true }).click();
      await expect(estilo.getByRole("button", { name: "Título", exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "Color del texto: Acento" }).click();
      await expect(page.getByRole("button", { name: "Color del texto: Acento" })).toHaveAttribute("aria-pressed", "true");
      await abrirPestana(page, "Diseño");
      await expect(page.getByLabel("Tamaño", { exact: true })).toHaveValue("48");

      // Botón: aspecto «Borde» y «Al tocarlo…» → WhatsApp.
      await abrirPestana(page, "Contenido");
      await addFromRail(page, "Botón");
      const aspecto = page.getByRole("group", { name: "Aspecto", exact: true });
      await aspecto.getByRole("button", { name: "Borde" }).click();
      await expect(aspecto.getByRole("button", { name: "Borde" })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("combobox", { name: "Acción", exact: true }).selectOption("whatsapp");
      await page.getByRole("textbox", { name: /Número de WhatsApp/ }).fill("5491100000000");

      // Imagen sin descripción: publicar se frena y lleva a la foto.
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      );
      await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({
        name: "qa-sin-descripcion.png",
        mimeType: "image/png",
        buffer: png,
      });
      await expect(page.getByText("Imagen subida.")).toBeVisible();
      await page.getByRole("button", { name: "Publicar", exact: true }).click();
      await expect(page.getByText(/Falta la descripción de 1 imagen/)).toBeVisible();
      const descripcion = page.getByPlaceholder("Ej.: Habitación doble con vista a la laguna");
      await expect(descripcion).toBeVisible();
      await expect(page.getByText("Publicado", { exact: true })).toHaveCount(0);

      // Con descripción, se publica; el botón sale con borde y fondo transparente.
      await descripcion.fill("Foto de prueba");
      await publish(page);
      await page.goto("/h/demo-giraldilla");
      const whatsapp = page.locator('a[href="https://wa.me/5491100000000"]').filter({ visible: true }).first();
      await expect(whatsapp).toBeVisible();
      await expect(whatsapp).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(whatsapp).toHaveCSS("border-top-style", "solid");
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("Fase B de punta a punta: recorte, esquinas, aspectos del botón y estilo de texto llegan al sitio público", async ({ page }) => {
    test.setTimeout(90_000);
    const snapshot = await snapshotWebsite();
    try {
      const site = fixtureSite();
      // Etiqueta única para no confundir con el «Reservar» del encabezado público.
      site.canvas.objects = site.canvas.objects.map((o) => (o.id === "qa-btn" ? { ...o, label: "QA Lleno" } : o));
      // B6: color principal distinto del verde por defecto, para ver que el lienzo lo usa.
      site.theme.primary = "#7a3e9d";
      site.canvas.objects.push(
        {
          id: "qa-foto",
          type: "image",
          x: 400,
          y: 80,
          w: 400,
          h: 300,
          url: "https://picsum.photos/seed/qa-fase-b/800/600",
          alt: "QA foto Fase B",
        } as never,
        { id: "qa-btn-borde", type: "button", x: 80, y: 600, w: 240, h: 56, label: "QA Borde", action: "reserve" } as never,
        { id: "qa-btn-texto", type: "button", x: 80, y: 700, w: 240, h: 56, label: "QA Texto", action: "reserve" } as never,
      );
      await setDraft(site);
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);
      const capas = await openRail(page, "Capas");
      const capa = (name: string) => capas.getByRole("button", { name, exact: true });

      // Foto: recorte «Entera» y esquinas «Redondas».
      await capa("QA foto Fase B").click();
      const recorte = page.getByRole("group", { name: "Recorte", exact: true });
      await recorte.getByRole("button", { name: "Entera" }).click();
      await expect(recorte.getByRole("button", { name: "Entera" })).toHaveAttribute("aria-pressed", "true");
      const esquinas = page.getByRole("group", { name: "Esquinas", exact: true });
      await esquinas.getByRole("button", { name: "Redondas" }).click();
      await expect(esquinas.getByRole("button", { name: "Redondas" })).toHaveAttribute("aria-pressed", "true");

      // Texto: estilo «Subtítulo».
      await capa("QA B").click();
      const estilo = page.getByRole("group", { name: "Estilo", exact: true });
      await estilo.getByRole("button", { name: "Subtítulo", exact: true }).click();
      await abrirPestana(page, "Diseño");
      await expect(page.getByLabel("Tamaño", { exact: true })).toHaveValue("28");

      // Botones: Lleno (el de la plantilla, explícito), Borde y Texto.
      await abrirPestana(page, "Contenido");
      const aspecto = () => page.getByRole("group", { name: "Aspecto", exact: true });
      // B6: en el lienzo, el botón sin color propio usa el principal del tema (como el sitio público).
      await expect(page.getByTestId("canvas-area").getByText("QA Lleno", { exact: true })).toHaveCSS(
        "background-color",
        "rgb(122, 62, 157)",
      );
      await capa("Botón · QA Lleno").click();
      await aspecto().getByRole("button", { name: "Lleno" }).click();
      await capa("Botón · QA Borde").click();
      await aspecto().getByRole("button", { name: "Borde" }).click();
      await capa("Botón · QA Texto").click();
      await aspecto().getByRole("button", { name: "Texto" }).click();
      await expect(aspecto().getByRole("button", { name: "Texto" })).toHaveAttribute("aria-pressed", "true");
      // B5: en «Texto» (y «Borde») no hay color de letra propio; se aclara cuál manda.
      const abrirLetra = async () => {
        await abrirPestana(page, "Diseño");
        const det = page.locator("details", { has: page.locator("summary", { hasText: "Letra y bordes" }) });
        if (!(await det.evaluate((el) => (el as HTMLDetailsElement).open))) await det.locator("summary").click();
      };
      await abrirLetra();
      await expect(page.getByText(/Con el aspecto «Texto», la letra usa el\s+color de arriba/)).toBeVisible();
      await expect(page.getByLabel("Color de la letra")).toHaveCount(0);
      await capa("Botón · QA Lleno").click();
      await abrirLetra();
      await expect(page.getByLabel("Color de la letra")).toBeVisible();

      await publish(page);

      // Sitio público en escritorio.
      await page.goto("/h/demo-giraldilla");
      const foto = page.getByRole("img", { name: "QA foto Fase B" }).filter({ visible: true }).first();
      await expect(foto).toBeVisible();
      await expect(foto).toHaveCSS("object-fit", "contain");
      expect(parseFloat(await foto.evaluate((el) => getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(12);

      const boton = (name: string) => page.getByRole("link", { name, exact: true }).filter({ visible: true }).first();
      await expect(boton("QA Lleno")).toHaveCSS("background-color", "rgb(122, 62, 157)");
      await expect(boton("QA Borde")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(boton("QA Borde")).toHaveCSS("border-top-style", "solid");
      await expect(boton("QA Texto")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(boton("QA Texto")).toHaveCSS("text-decoration-line", "underline");
      await expect(boton("QA Texto")).toHaveCSS("border-top-style", "none");

      const subtitulo = page.getByText("QA B", { exact: true }).filter({ visible: true }).first();
      await expect(subtitulo).toHaveCSS("font-weight", "700");
      // El texto sin estilo sigue normal.
      await expect(page.getByText("QA A", { exact: true }).filter({ visible: true }).first()).toHaveCSS("font-weight", "400");
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("primer arranque con plantilla y datos del hotel; secciones listas con clic y arrastrando", async ({ page }) => {
    test.setTimeout(90_000);
    const snapshot = await snapshotWebsite();
    try {
      // Sitio vacío: el editor ofrece el primer arranque.
      const blank = {
        theme: { primary: "#134e48", accent: "#b98a2e", background: "#f8f4eb", text: "#22302c", font: "sans" },
        canvas: { width: 1000, height: 1600, background: "#f8f4eb", objects: [] },
      };
      const { error } = await serviceClient().from("website_content").update({ draft: blank }).eq("hotel_id", DEMO_HOTEL_ID);
      if (error) throw new Error(error.message);

      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.getByRole("link", { name: "Sitio web" }).click();
      await page.waitForURL(/\/website$/);
      const dialogo = page.getByRole("dialog", { name: "¿Cómo querés que arranque tu sitio?" });
      await expect(dialogo).toBeVisible();
      await expect(dialogo.getByRole("radio", { name: /Empezar en blanco/ })).toBeVisible();
      await dialogo.getByRole("radio", { name: /Clásico laguna/ }).click();
      await dialogo.getByRole("radio", { name: /Varias páginas/ }).click();
      await dialogo.getByRole("button", { name: "Siguiente" }).click();

      // Paso 2: datos precargados desde Ajustes; se pueden cambiar.
      const datos = page.getByRole("dialog", { name: "Datos de tu hotel" });
      await expect(datos.getByLabel("Nombre del hotel")).toHaveValue("Hotel Demo Giraldilla");
      await datos.getByLabel("Nombre del hotel").fill("Posada QA");
      await datos.getByRole("button", { name: "Crear mi sitio" }).click();
      await expect(datos).toHaveCount(0);

      // La plantilla quedó con el nombre del hotel, en un sitio de varias páginas.
      const lienzo = page.getByTestId("canvas-area");
      await expect(lienzo.getByText("Posada QA junto a la laguna")).toBeVisible();
      await expect(page.getByLabel("Página que se edita")).toBeVisible();
      await expect(page.getByTestId("save-status")).toHaveText(/Guardado/, { timeout: 15_000 });

      // Sección con clic: al final de la página.
      const agregar = await openRail(page, "Agregar");
      await agregar.getByRole("listitem", { name: "Agregar sección Galería" }).click();
      await expect(page.getByText(/Sección «Galería» agregada/)).toBeVisible();
      await expect(lienzo.getByText("Conocé el lugar")).toBeAttached();

      // Sección arrastrada arriba de todo: queda antes que la galería.
      await canvasBox(page);
      await agregar.getByRole("listitem", { name: "Agregar sección Opiniones de huéspedes" }).dragTo(lienzo, {
        targetPosition: { x: 60, y: 140 },
      });
      await expect(page.getByText(/Sección «Opiniones de huéspedes» agregada/)).toBeVisible();
      const opiniones = await lienzo.getByText("Lo que dicen nuestros huéspedes").boundingBox();
      const galeria = await lienzo.getByText("Conocé el lugar").boundingBox();
      if (!opiniones || !galeria) throw new Error("No se pudieron medir las secciones.");
      expect(opiniones.y).toBeLessThan(galeria.y);

      // Una sección es un solo paso de deshacer.
      await page.getByTitle("Deshacer (Ctrl+Z)").click();
      await expect(lienzo.getByText("Lo que dicen nuestros huéspedes")).toHaveCount(0);
      await expect(lienzo.getByText("Conocé el lugar")).toBeAttached();
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("versión celular: ordenar arrastrando o con flechas, ocultar solo en celular y deshacer", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(fixtureSite());
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);
      await page.getByRole("group", { name: "Escritorio o celular" }).getByRole("button", { name: "Celular" }).click();

      const panel = page.getByRole("complementary", { name: "Orden en celular" });
      await expect(panel).toBeVisible();
      const orden = () => panel.locator("[data-mobile-entry]").evaluateAll((els) => els.map((el) => el.getAttribute("data-mobile-entry")));
      await expect.poll(orden).toEqual(["qa-a", "qa-b", "qa-c", "qa-btn"]);

      // Flechas: bajar A.
      await panel.getByRole("button", { name: "Bajar QA A" }).click();
      await expect.poll(orden).toEqual(["qa-b", "qa-a", "qa-c", "qa-btn"]);

      // Ojo: C se oculta solo en celular.
      await panel.getByRole("button", { name: "Ocultar en celular: QA C" }).click();
      await expect.poll(orden).toEqual(["qa-b", "qa-a", "qa-btn"]);
      await expect(panel.getByRole("button", { name: "Mostrar en celular: QA C" })).toBeVisible();
      const vista = page.getByTestId("mobile-preview");
      await expect(vista).not.toContainText("QA C");
      const texto = await vista.innerText();
      expect(texto.indexOf("QA B")).toBeLessThan(texto.indexOf("QA A"));

      // Arrastrar A arriba de todo.
      await panel.locator('[data-mobile-entry="qa-a"]').dragTo(panel.locator('[data-mobile-entry="qa-b"]'));
      await expect.poll(orden).toEqual(["qa-a", "qa-b", "qa-btn"]);

      // Cada cambio es un paso de deshacer.
      await page.getByTitle("Deshacer (Ctrl+Z)").click();
      await expect.poll(orden).toEqual(["qa-b", "qa-a", "qa-btn"]);
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("editor en el teléfono (390 px): tocar un texto abre la hoja, se cambia y se guarda solo", async ({ page }) => {
    test.setTimeout(60_000);
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(fixtureSite());
      await page.setViewportSize({ width: 390, height: 844 });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${DEMO_HOTEL_ID}/website`);

      await expect(page.getByRole("note")).toHaveText(/El diseño fino se hace en la compu/);
      // Sin lienzo: no se mueve ni se redimensiona desde el teléfono.
      await expect(page.getByTestId("canvas-area")).toHaveCount(0);

      await page.getByRole("button", { name: "Editar QA B" }).click();
      const hoja = page.getByRole("dialog", { name: "Editar QA B" });
      await expect(hoja).toBeVisible();
      await hoja.getByRole("textbox", { name: "Texto", exact: true }).fill("QA B desde el teléfono");
      await hoja.getByRole("button", { name: "Color del texto: Acento" }).click();
      await hoja.getByRole("button", { name: "Listo" }).click();
      await expect(hoja).toHaveCount(0);

      // El botón también se edita (texto y acción).
      await page.getByRole("button", { name: /Editar Botón/ }).click();
      const hojaBoton = page.getByRole("dialog", { name: /Editar Botón/ });
      await hojaBoton.getByLabel("Texto del botón").fill("Escribinos");
      await hojaBoton.getByRole("combobox", { name: "Acción", exact: true }).selectOption("whatsapp");
      await hojaBoton.getByRole("textbox", { name: /Número de WhatsApp/ }).fill("5491100001111");
      await hojaBoton.getByRole("button", { name: "Listo" }).click();

      await expect(page.getByTestId("save-status")).toHaveText(/Guardado/, { timeout: 15_000 });
      await page.reload();
      await expect(page.getByRole("button", { name: "Editar QA B desde el teléfono" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Editar Botón · Escribinos" })).toBeVisible();
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("M2: «← Panel» como botón secundario (h-8 en escritorio, ≥44 px en teléfono) y vuelve al panel", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${DEMO_HOTEL_ID}/website`);

    const back = page.getByRole("link", { name: "Panel", exact: true });
    await expect(back).toBeVisible();
    const desktopBox = await back.boundingBox();
    expect(desktopBox).toBeTruthy();
    expect(desktopBox!.height).toBeGreaterThanOrEqual(30);
    expect(desktopBox!.height).toBeLessThanOrEqual(34);
    const border = await back.evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.borderTopWidth} ${style.borderStyle}`;
    });
    expect(border).toBe("1px solid");

    await page.setViewportSize({ width: 390, height: 844 });
    const backPhone = page.getByRole("link", { name: "Volver al panel" });
    await expect(backPhone).toBeVisible();
    const phoneBox = await backPhone.boundingBox();
    expect(phoneBox).toBeTruthy();
    expect(phoneBox!.height).toBeGreaterThanOrEqual(44);

    await backPhone.click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("M10: guardar mi plantilla, restaurarla (con deshacer) y borrarla", async ({ page }) => {
    test.setTimeout(120_000);
    const snapshot = await snapshotWebsite();
    const name = `QA Propia ${Date.now()}`;
    try {
      await setDraft(fixtureSite());
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${DEMO_HOTEL_ID}/website`);
      await expect(page.getByRole("button", { name: "Publicar", exact: true })).toBeVisible();

      await page.getByRole("button", { name: "Más opciones del sitio" }).click();
      await page.getByRole("menuitem", { name: "Plantillas…" }).click();
      await expect(page.getByRole("heading", { name: "Plantillas", exact: true })).toBeVisible();
      await page.getByLabel("Nombre de mi plantilla").fill(name);
      await page.getByRole("button", { name: "Guardar mi plantilla" }).click();
      await expect(page.getByText(`Plantilla «${name}» guardada.`)).toBeVisible({ timeout: 20_000 });
      const { data: saved } = await serviceClient()
        .from("website_saved_templates")
        .select("content")
        .eq("hotel_id", DEMO_HOTEL_ID)
        .eq("name", name)
        .single();
      expect(JSON.stringify(saved!.content)).toContain("QA A");

      // Cambiar el borrador con una plantilla del sistema y después restaurar la propia.
      await page.getByRole("button", { name: "Usar esta plantilla" }).first().click();
      await expect(page.getByText(/aplicada\. Guardá el borrador/)).toBeVisible();
      await page.getByRole("button", { name: "Más opciones del sitio" }).click();
      await page.getByRole("menuitem", { name: "Plantillas…" }).click();
      const row = page.locator("li", { hasText: name });
      await row.getByRole("button", { name: "Restaurar" }).click();
      await row.getByRole("button", { name: "Confirmar restauración" }).click();
      await expect(page.getByText(/restaurada en el borrador/)).toBeVisible();

      // Deshacer vuelve a la plantilla del sistema recién aplicada (queda rehacer disponible).
      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect(page.getByRole("button", { name: "Rehacer" })).toBeEnabled();

      // Borrar la plantilla guardada (no toca el borrador).
      await page.getByRole("button", { name: "Más opciones del sitio" }).click();
      await page.getByRole("menuitem", { name: "Plantillas…" }).click();
      const row2 = page.locator("li", { hasText: name });
      await row2.getByRole("button", { name: "Borrar" }).click();
      await row2.getByRole("button", { name: "Confirmar borrado" }).click();
      await expect(page.getByText(`Plantilla «${name}» borrada.`)).toBeVisible({ timeout: 20_000 });
      const { count } = await serviceClient()
        .from("website_saved_templates")
        .select("id", { count: "exact", head: true })
        .eq("hotel_id", DEMO_HOTEL_ID)
        .eq("name", name);
      expect(count).toBe(0);
    } finally {
      await serviceClient().from("website_saved_templates").delete().eq("name", name);
      await restoreWebsite(snapshot);
    }
  });

  test("barrita sobre la selección y menú ⋯", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);

      // La barra flotante tiene sus atajos en la ayuda emergente.
      await expect(tool(page, "Mano")).toHaveAttribute("title", "Mano (H)");

      const { box } = await canvasBox(page);
      await tool(page, "Texto").click();
      await page.mouse.click(box.x + 40, box.y + 100);
      const inlineEditor = page.getByTestId("canvas-area").locator("textarea");
      await inlineEditor.fill("QA barrita");
      await page.keyboard.press("Tab");
      await openRail(page, "Capas");
      await page.getByRole("button", { name: "QA barrita", exact: true }).click();

      const barrita = page.getByTestId("selection-toolbar");
      await expect(barrita).toBeVisible();
      await barrita.getByLabel("Tamaño de letra").fill("40");
      await abrirPestana(page, "Diseño");
      await expect(page.getByLabel("Tamaño", { exact: true })).toHaveValue("40");
      await barrita.getByRole("button", { name: "Negrita" }).click();
      await expect(barrita.getByRole("button", { name: "Negrita" })).toHaveAttribute("aria-pressed", "true");
      const objeto = page.locator('[data-canvas-object="text"]').filter({ hasText: "QA barrita" });

      // La barrita queda arriba del objeto.
      const barra = await barrita.boundingBox();
      const caja = await objeto.boundingBox();
      if (!barra || !caja) throw new Error("No se pudo medir la barrita.");
      expect(barra.y + barra.height).toBeLessThanOrEqual(caja.y + 1);

      // Menú ⋯: plantillas, ir a la web y despublicar/publicar el sitio.
      await page.getByRole("button", { name: "Más opciones del sitio" }).click();
      await expect(page.getByRole("menuitem", { name: "Plantillas…" })).toBeVisible();
      await expect(page.getByRole("menuitem", { name: /Despublicar el sitio|Publicar el sitio/ })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menuitem", { name: "Plantillas…" })).toHaveCount(0);

      // El «?» abre la ayuda (ya no hay cartel fijo).
      await page.getByRole("button", { name: "Ayuda del editor" }).click();
      await expect(page.getByText(/El borrador se guarda solo/)).toBeVisible();
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("vista Páginas: miniaturas, entrar a editar, Esc, mover un marco y deshacer", async ({ page }) => {
    const snapshot = await snapshotWebsite();

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);

      const modo = page.getByRole("group", { name: "Vista del editor" });

      // Sitio de una página: no hay vista Páginas, se ofrece convertir.
      await (await openRail(page, "Páginas")).getByLabel("Tipo de sitio").selectOption("single");
      await expect(modo).toHaveCount(0);
      await page.getByRole("button", { name: "Convertir en varias páginas" }).click();
      await expect(modo).toBeVisible();
      await page.getByRole("button", { name: "+ Página", exact: true }).click();
      await page.getByRole("button", { name: "+ Página", exact: true }).click();

      // Vista general con un marco por página y la miniatura real.
      await modo.getByRole("button", { name: "Páginas" }).click();
      const tablero = page.getByTestId("pages-board");
      await expect(tablero).toBeVisible();
      const marcos = tablero.locator("[data-board-page]");
      await expect(marcos).toHaveCount(3);
      await expect(tablero.getByText("Página 3", { exact: true })).toBeVisible();
      await expect(page.getByText("Ajustar", { exact: true })).toBeVisible();

      // Doble clic en la página 2 → Editar esa página; Esc sin selección → vuelve.
      await tablero.locator('[data-board-page="pagina-2"]').dblclick();
      await expect(modo.getByRole("button", { name: "Editar" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("canvas-area")).toBeVisible();
      await expect(page.getByLabel("Página que se edita")).toHaveValue("1");
      await page.keyboard.press("Escape");
      await expect(tablero).toBeVisible();

      // Enter sobre una página seleccionada también entra a editarla.
      await tablero.locator('[data-board-page="pagina-3"]').focus();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("canvas-area")).toBeVisible();
      await expect(page.getByLabel("Página que se edita")).toHaveValue("2");
      await page.keyboard.press("Escape");
      await expect(tablero).toBeVisible();

      // Mover el marco de la página 3 arrastrando su nombre; deshacer lo devuelve.
      // Se compara la posición guardada del marco (px del lienzo de páginas), no su
      // lugar en pantalla, para no depender del zoom ni del desplazamiento.
      const marco = tablero.locator('[data-board-page="pagina-3"]');
      const topDelMarco = () => marco.evaluate((el) => parseFloat((el as HTMLElement).style.top));
      const antes = await topDelMarco();
      const nombre = tablero.getByText("Página 3", { exact: true });
      await expect(nombre).toBeInViewport();
      const caja = await nombre.boundingBox();
      if (!caja) throw new Error("No se pudo medir el nombre de la página.");
      await page.mouse.move(caja.x + 10, caja.y + caja.height / 2);
      await page.mouse.down();
      await page.mouse.move(caja.x + 60, caja.y + 80, { steps: 8 });
      await page.mouse.up();
      await expect.poll(async () => (await topDelMarco()) - antes).toBeGreaterThan(40);
      await page.keyboard.press("Control+z");
      await expect.poll(async () => Math.abs((await topDelMarco()) - antes)).toBeLessThan(1);
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("vista Páginas: flechas de vínculos, crear uno arrastrando, deshacer y publicar", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    const base = fixtureSite();
    const lienzo = (objects: unknown[]) => ({ width: 1000, height: 1600, background: "#f8f4eb", objects });
    const boton = (id: string, y: number, label: string, extra: Record<string, string>) => ({
      id, type: "button", x: 80, y, w: 240, h: 56, label, ...extra,
    });
    const inicio = lienzo([
      boton("qa-ver-hab", 500, "QA Ver habitaciones", { action: "page", target: "habitaciones" }),
      boton("qa-contacto", 700, "QA Contacto", { action: "reserve" }),
    ]);
    try {
      await setDraft({
        theme: base.theme,
        siteType: "multi",
        canvas: inicio,
        pages: [
          { slug: "inicio", title: "Inicio", canvas: inicio },
          { slug: "habitaciones", title: "Habitaciones", canvas: lienzo([]) },
          { slug: "contacto", title: "Contacto", canvas: lienzo([]) },
        ],
      });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);
      await page.getByRole("group", { name: "Vista del editor" }).getByRole("button", { name: "Páginas" }).click();
      const tablero = page.getByTestId("pages-board");
      await expect(tablero.locator("[data-board-page]")).toHaveCount(3);

      // Flecha Inicio → Habitaciones; el botón «Vínculos» las oculta y las vuelve a mostrar.
      const flecha = (objeto: string) => tablero.locator(`[data-link-object="${objeto}"]`);
      await expect(flecha("qa-ver-hab")).toHaveAttribute("data-link-to", "habitaciones");
      // Azul y continua con la página de origen seleccionada; gris punteada si se selecciona otra.
      await expect(flecha("qa-ver-hab")).toHaveAttribute("data-link-active", "true");
      await tablero.locator('[data-board-page="contacto"]').click({ position: { x: 20, y: 20 } });
      await expect(flecha("qa-ver-hab")).toHaveAttribute("data-link-active", "false");
      await expect(flecha("qa-ver-hab")).toHaveAttribute("stroke-dasharray", /\d/);
      await tablero.locator('[data-board-page="inicio"]').click({ position: { x: 20, y: 20 } });
      await expect(flecha("qa-ver-hab")).toHaveAttribute("data-link-active", "true");
      await expect(flecha("qa-contacto")).toHaveCount(0);
      const vinculos = page.getByRole("button", { name: "Vínculos", exact: true });
      await vinculos.click();
      await expect(flecha("qa-ver-hab")).toHaveCount(0);
      await vinculos.click();
      await expect(flecha("qa-ver-hab")).toHaveCount(1);

      // Señalar «QA Contacto» muestra el punto azul; arrastrarlo a «Contacto» crea el vínculo.
      async function vincularContacto() {
        const zona = tablero.locator('[data-board-button="inicio:qa-contacto"]');
        await zona.hover({ position: { x: 5, y: 5 } });
        const punto = tablero.getByTestId("link-handle");
        await expect(punto).toBeVisible();
        const desde = await punto.boundingBox();
        const hasta = await tablero.locator('[data-board-page="contacto"]').boundingBox();
        if (!desde || !hasta) throw new Error("No se pudo medir el punto o la página destino.");
        await page.mouse.move(desde.x + desde.width / 2, desde.y + desde.height / 2);
        await page.mouse.down();
        await page.mouse.move(hasta.x + hasta.width / 2, hasta.y + hasta.height / 2, { steps: 10 });
        await expect(tablero.getByTestId("link-drag-line")).toHaveCount(1);
        await page.mouse.up();
        await expect(flecha("qa-contacto")).toHaveAttribute("data-link-to", "contacto");
      }
      await vincularContacto();
      await expect(page.getByText("Vínculo creado: el botón lleva a «Contacto»")).toBeVisible();

      // Un paso de deshacer.
      await page.keyboard.press("Control+z");
      await expect(flecha("qa-contacto")).toHaveCount(0);
      await expect(flecha("qa-ver-hab")).toHaveCount(1);

      // Soltar en el vacío no cambia nada.
      const zona = tablero.locator('[data-board-button="inicio:qa-contacto"]');
      await zona.hover({ position: { x: 5, y: 5 } });
      const punto = await tablero.getByTestId("link-handle").boundingBox();
      const caja = await tablero.boundingBox();
      if (!punto || !caja) throw new Error("No se pudo medir el tablero.");
      await page.mouse.move(punto.x + punto.width / 2, punto.y + punto.height / 2);
      await page.mouse.down();
      await page.mouse.move(caja.x + 8, caja.y + caja.height - 8, { steps: 6 });
      await page.mouse.up();
      await expect(flecha("qa-contacto")).toHaveCount(0);

      // Vincular de nuevo, publicar y verificar que el botón del sitio público lleva a la página.
      await vincularContacto();
      await publish(page);
      await page.goto("/h/demo-giraldilla");
      await page.getByRole("link", { name: "QA Contacto" }).click();
      await page.waitForURL(/\/h\/demo-giraldilla\/contacto$/);
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("panel Páginas: revisar vínculos, renombrar con doble clic, borrar con vínculos entrantes y aviso al publicar", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    const base = fixtureSite();
    const lienzo = (objects: unknown[]) => ({ width: 1000, height: 1600, background: "#f8f4eb", objects });
    const boton = (id: string, y: number, label: string, target: string) => ({
      id, type: "button", x: 80, y, w: 240, h: 56, label, action: "page", target,
    });
    const inicio = lienzo([
      boton("qa-a-hab", 500, "QA A habitaciones", "habitaciones"),
      boton("qa-roto", 700, "QA Roto", "vieja"),
    ]);
    try {
      await setDraft({
        theme: base.theme,
        siteType: "multi",
        canvas: inicio,
        pages: [
          { slug: "inicio", title: "Inicio", canvas: inicio },
          { slug: "habitaciones", title: "Habitaciones", canvas: lienzo([]) },
          { slug: "contacto", title: "Contacto", canvas: lienzo([]) },
        ],
        // «Contacto» fuera del menú y sin vínculos: no se puede llegar a ella.
        nav: [{ pageSlug: "inicio" }, { pageSlug: "habitaciones" }],
      });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);
      const panel = await openRail(page, "Páginas");
      const revisar = panel.getByRole("region", { name: "Revisar vínculos" });

      // Avisos: el botón roto y la página a la que no se llega; conteo «2 →» en Inicio.
      await expect(revisar.getByText("«Botón · QA Roto» en «Inicio» lleva a «vieja», que ya no existe.")).toBeVisible();
      await expect(revisar.getByText("«Contacto» no está en el menú y ningún botón lleva a ella.")).toBeVisible();
      await expect(panel.getByTestId("outgoing-count")).toContainText("2");

      // «Ir al botón» lleva a editar Inicio con el botón seleccionado.
      await revisar.getByRole("button", { name: "Ir al botón" }).click();
      const modo = page.getByRole("group", { name: "Vista del editor" });
      await expect(modo.getByRole("button", { name: "Editar" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByLabel("Página que se edita")).toHaveValue("0");

      // Renombrar con doble clic: cambia el nombre, no el slug (el vínculo sigue sano).
      await panel.getByRole("button", { name: "Habitaciones", exact: true }).dblclick();
      const nombre = panel.getByLabel("Nombre de la página Habitaciones");
      await nombre.fill("Cuartos");
      await nombre.press("Enter");
      await expect(panel.getByRole("button", { name: "Cuartos", exact: true })).toBeVisible();
      await expect(revisar.getByRole("listitem")).toHaveCount(2);

      // Borrar «Cuartos», a la que lleva un botón de Inicio: se ofrece pasarlo a Inicio.
      await panel.getByRole("button", { name: "Eliminar Cuartos" }).click();
      const confirmar = panel.getByRole("group", { name: "Confirmar eliminar Cuartos" });
      await expect(confirmar).toContainText("1 botón de otra página lleva a ella y quedaría sin destino.");
      await confirmar.getByRole("button", { name: "Sí, y pasarlos a «Inicio»" }).click();
      await expect(panel.getByRole("button", { name: "Cuartos", exact: true })).toHaveCount(0);
      // El botón pasó a Inicio: no hay un aviso nuevo de vínculo roto.
      await expect(revisar.getByText(/lleva a «habitaciones»/)).toHaveCount(0);
      await expect(revisar.getByText(/QA Roto/)).toBeVisible();

      // Un paso de deshacer devuelve la página.
      await page.getByRole("button", { name: "Deshacer", exact: true }).click();
      await expect(panel.getByRole("button", { name: "Cuartos", exact: true })).toBeVisible();

      // Publicar con un botón sin destino: aviso no bloqueante.
      await page.getByRole("button", { name: "Publicar", exact: true }).click();
      const aviso = page.getByRole("alertdialog", { name: "Botones sin destino" });
      await expect(aviso).toContainText("Hay 1 botón sin destino. ¿Publicar igual?");
      await aviso.getByRole("button", { name: "Revisar vínculos" }).click();
      await expect(aviso).toHaveCount(0);
      await page.getByRole("button", { name: "Publicar", exact: true }).click();
      await aviso.getByRole("button", { name: "Publicar igual" }).click();
      await expect(page.getByText(/Publicado: lo que ves en el editor|Guardado y publicado/)).toBeVisible();
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("Ctrl+A elige todo menos bloqueados y ocultos; Supr los deja", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(sitioSeleccion());
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);

      await page.keyboard.press("Control+a");
      await expect(page.getByText("2 objetos seleccionados")).toBeVisible();

      await page.keyboard.press("Delete");
      const textos = page.locator('[data-canvas-object="text"]');
      await expect(textos.filter({ hasText: "QA Visible" })).toHaveCount(0);
      await expect(textos.filter({ hasText: "QA Bloqueado" })).toHaveCount(1);

      const panel = await openRail(page, "Capas");
      await expect(panel.getByRole("button", { name: "QA Oculto", exact: true })).toBeVisible();
      await expect(panel.getByRole("button", { name: "QA Bloqueado", exact: true })).toBeVisible();
      await expect(panel.getByRole("button", { name: "QA Visible", exact: true })).toHaveCount(0);
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("estirar varios con una pausa en el medio es un solo paso de deshacer", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(sitioSeleccion());
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);

      const panel = await openRail(page, "Capas");
      const filas = panel.locator("button:not([aria-label])");
      await expect(filas.nth(1)).toContainText("QA Visible");
      await filas.nth(1).click();
      await page.keyboard.down("Shift");
      await filas.nth(4).click();
      await page.keyboard.up("Shift");
      await expect(page.getByTestId("selection-frame")).toBeVisible();

      const objeto = page.locator('[data-canvas-object="text"]').filter({ hasText: "QA Visible Dos" });
      const antes = await objeto.boundingBox();
      if (!antes) throw new Error("No se pudo medir el objeto estirado.");

      const manija = page.getByTestId("group-resize-handle").nth(4);
      await manija.scrollIntoViewIfNeeded();
      const caja = await manija.boundingBox();
      if (!caja) throw new Error("No se pudo medir la manija de estirar.");
      const cx = caja.x + caja.width / 2;
      const cy = caja.y + caja.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 60, cy + 30, { steps: 5 });
      await page.waitForTimeout(1100);
      await page.mouse.move(cx + 130, cy + 70, { steps: 5 });
      await page.mouse.up();
      await expect
        .poll(async () => Math.round((await objeto.boundingBox())?.width ?? 0))
        .toBeGreaterThan(Math.round(antes.width) + 20);

      await page.keyboard.press("Control+z");
      await expect
        .poll(async () => Math.round((await objeto.boundingBox())?.width ?? 0))
        .toBe(Math.round(antes.width));
    } finally {
      await restoreWebsite(snapshot);
    }
  });

  test("doble clic en un grupo aísla el objeto; otro entra a editarlo; Esc vuelve al grupo", async ({ page }) => {
    const snapshot = await snapshotWebsite();
    try {
      await setDraft(sitioGrupo());
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await openEditor(page);

      const g1 = page.locator('[data-canvas-object="text"]').filter({ hasText: "QA Grupo Uno" });
      const g2 = page.locator('[data-canvas-object="text"]').filter({ hasText: "QA Grupo Dos" });
      await expect(g1).toBeVisible();

      // Primer doble clic: solo ese objeto (panel de uno, no el de varios).
      await g1.dblclick();
      await expect(page.getByText("2 objetos seleccionados")).toHaveCount(0);
      await expect(page.getByLabel("X", { exact: true })).toBeVisible();

      // Segundo doble clic: entra la edición de texto.
      await g1.dblclick();
      const inline = page.getByTestId("canvas-area").locator("textarea");
      await expect(inline).toBeVisible();
      await inline.fill("QA Grupo Uno Solo");
      await page.keyboard.press("Tab");

      // Moverlo solo arrastra a ese objeto.
      const caja = await page
        .locator('[data-canvas-object="text"]')
        .filter({ hasText: "QA Grupo Uno Solo" })
        .boundingBox();
      if (!caja) throw new Error("No se pudo medir el objeto aislado.");
      await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
      await page.mouse.down();
      await page.mouse.move(caja.x + caja.width / 2 + 40, caja.y + caja.height / 2, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(600);

      // Esc vuelve a elegir el grupo entero.
      await page.keyboard.press("Escape");
      await expect(page.getByText("2 objetos seleccionados")).toBeVisible();

      // El compañero no se movió: al aislarlo, su X sigue siendo la original.
      await g2.dblclick();
      await expect(page.getByLabel("X", { exact: true })).toHaveValue("80");
    } finally {
      await restoreWebsite(snapshot);
    }
  });
});
