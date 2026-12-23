import { existsSync, mkdirSync } from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

/**
 * Paquete 22: paneles con dos tamaños (lateral ~480 px y ventana ancha centrada para la promo).
 * Comprueba en 1440, 1024 y 390 px que no haya scroll horizontal ni etiquetas pisadas y que
 * Guardar y Cancelar se vean sin desplazar; el cierre con Esc, la X y Cancelar, el aviso de
 * cambios sin guardar y el foco adentro; y el alta de una promo (paquete y descuento).
 *
 * Con `PANEL_SHOTS=<carpeta>` guarda las capturas de evidencia.
 */

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const STAMP = Date.now();
const PACKAGE_PROMO = `QA Paquete ${STAMP}`;
const DISCOUNT_PROMO = `QA Descuento ${STAMP}`;
const WIDTHS = [1440, 1024, 390];
const SHOTS = process.env.PANEL_SHOTS;

let hotelId = "";

test.beforeAll(async () => {
  const { data } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
  hotelId = data!.id as string;
});

test.afterAll(async () => {
  // Limpieza: las promos de prueba quedan archivadas (baja lógica).
  if (!hotelId) return;
  await admin
    .from("promos")
    .update({ archived_at: new Date().toISOString() })
    .eq("hotel_id", hotelId)
    .in("name", [PACKAGE_PROMO, DISCOUNT_PROMO])
    .is("archived_at", null);
});

/** Sin scroll horizontal en la página ni en el panel, y sin etiquetas que se pisen. */
async function expectTidy(page: Page, dialog: Locator) {
  const overflow = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const body = el.querySelector<HTMLElement>("[data-panel-body]")!;
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      dialog: el.scrollWidth - el.clientWidth,
      body: body.scrollWidth - body.clientWidth,
    };
  });
  expect(overflow.page, "scroll horizontal de la página").toBeLessThanOrEqual(0);
  expect(overflow.dialog, "scroll horizontal del panel").toBeLessThanOrEqual(0);
  expect(overflow.body, "scroll horizontal del cuerpo").toBeLessThanOrEqual(0);

  const clashes = await dialog.evaluate((root) => {
    const boxes = Array.from(root.querySelectorAll("label > span.font-medium, legend"))
      .map((el) => ({ text: el.textContent ?? "", r: el.getBoundingClientRect() }))
      .filter((b) => b.r.width > 0 && b.r.height > 0);
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r;
        const b = boxes[j].r;
        const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        if (overlap) out.push(`${boxes[i].text} / ${boxes[j].text}`);
      }
    }
    return out;
  });
  expect(clashes, "etiquetas pisadas").toEqual([]);
}

async function checkPanel(page: Page, url: string, name: string | RegExp, saveLabel: string, shot: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(url);
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog).toBeVisible();
    await expectTidy(page, dialog);
    await expect(dialog.getByRole("button", { name: saveLabel })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("link", { name: "Cancelar", exact: true })).toBeInViewport({ ratio: 1 });
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/${shot}-${width}.png` });
    }
  }
}

test.describe("Paneles: tamaño y orden (Paquete 22)", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, DEMO.owner.email, DEMO.owner.password);
  });

  test("Nueva promo, Editar habitación y Editar tipo se ven completos en 1440, 1024 y 390 px", async ({ page }) => {
    test.setTimeout(180_000);
    const [{ data: room }, { data: type }] = await Promise.all([
      admin.from("rooms").select("id, code").eq("hotel_id", hotelId).eq("status", "active").order("code").limit(1).single(),
      admin.from("room_categories").select("id, name").eq("hotel_id", hotelId).eq("status", "active").order("name").limit(1).single(),
    ]);

    await checkPanel(page, `/dashboard/${hotelId}/rooms?tab=promos&nuevo=1`, "Nueva promo", "Crear promo", "nueva-promo");
    // Etapa 15: las promos pasaron de ventana ancha centrada a lateral de 480 px.
    await expect(page.getByRole("dialog", { name: "Nueva promo" })).toHaveAttribute("data-panel-size", "medium");

    await checkPanel(
      page,
      `/dashboard/${hotelId}/rooms?edit=${room!.id}`,
      `Habitación ${room!.code}`,
      "Guardar cambios",
      "editar-habitacion",
    );
    await checkPanel(page, `/dashboard/${hotelId}/rooms?tab=tipos&edit=${type!.id}`, type!.name as string, "Guardar cambios", "editar-tipo");

    // En escritorio, todos los paneles laterales miden 480 px pegados a la derecha.
    await page.setViewportSize({ width: 1440, height: 900 });
    const sideBox = await page.getByRole("dialog").boundingBox();
    expect(Math.round(sideBox!.width)).toBe(480);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=promos&nuevo=1`);
    const promoBox = await page.getByRole("dialog", { name: "Nueva promo" }).boundingBox();
    expect(Math.round(promoBox!.width)).toBe(480);
    expect(Math.round(promoBox!.x + promoBox!.width)).toBe(1440);

    // Con el menú lateral fijado abierto, los paneles no toman el ancho del menú (8.211: la regla
    // del menú alcanzaba a cualquier `aside` y dejaba la ventana de la promo en 256 px).
    await page.context().addCookies([{ name: "sidebar-expanded", value: "1", url: page.url() }]);
    await page.setViewportSize({ width: 1425, height: 741 });
    await page.goto(`/dashboard/${hotelId}/rooms?tab=promos&nuevo=1`);
    await expect(page.locator(".app-shell")).toHaveAttribute("data-sidebar", "expanded");
    const wideOpen = page.getByRole("dialog", { name: "Nueva promo" });
    expect(Math.round((await wideOpen.boundingBox())!.width)).toBe(480);
    await expectTidy(page, wideOpen);
    await page.goto(`/dashboard/${hotelId}/rooms?edit=${room!.id}`);
    expect(Math.round((await page.getByRole("dialog").boundingBox())!.width)).toBe(480);
  });

  test("La promo muestra solo los campos de su tipo, con los cuatro grupos", async ({ page }) => {
    await page.goto(`/dashboard/${hotelId}/rooms?tab=promos&nuevo=1`);
    const dialog = page.getByRole("dialog", { name: "Nueva promo" });
    for (const group of ["Qué es", "Cuánto", "Cuándo", "A qué se aplica"]) {
      await expect(dialog.getByRole("heading", { name: group, exact: true })).toBeVisible();
    }
    await expect(dialog.getByLabel("Noches", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("spinbutton", { name: "Descuento (%)" })).toBeHidden();
    await dialog.getByRole("radio", { name: /Descuento/ }).check();
    await expect(dialog.getByRole("spinbutton", { name: "Descuento (%)" })).toBeVisible();
    await expect(dialog.getByLabel("Noches", { exact: true })).toBeHidden();
  });

  test("Crear una promo de paquete y una de descuento desde el formulario nuevo", async ({ page }) => {
    await page.goto(`/dashboard/${hotelId}/rooms?tab=promos&nuevo=1`);
    let dialog = page.getByRole("dialog", { name: "Nueva promo" });
    await dialog.getByLabel(/^Nombre/).fill(PACKAGE_PROMO);
    await dialog.getByLabel("Noches", { exact: true }).fill("3");
    await dialog.getByLabel("Precio ($)", { exact: true }).fill("90000");
    await dialog.getByLabel("Mínimo de noches (opcional)").fill("2");
    await dialog.getByRole("button", { name: "Crear promo" }).click();
    await expect(page.getByText(`Promo «${PACKAGE_PROMO}» guardada`)).toBeVisible();

    await page.goto(`/dashboard/${hotelId}/rooms?tab=promos&nuevo=1`);
    dialog = page.getByRole("dialog", { name: "Nueva promo" });
    await dialog.getByLabel(/^Nombre/).fill(DISCOUNT_PROMO);
    await dialog.getByRole("radio", { name: /Descuento/ }).check();
    await dialog.getByRole("spinbutton", { name: "Descuento (%)" }).fill("15");
    await dialog.getByLabel("Día en que se reserva").check();
    await dialog.getByRole("button", { name: "Crear promo" }).click();
    await expect(page.getByText(`Promo «${DISCOUNT_PROMO}» guardada`)).toBeVisible();

    const { data } = await admin
      .from("promos")
      .select("name, kind, package_nights, package_price_cents, discount_percent, date_basis, min_nights")
      .eq("hotel_id", hotelId)
      .in("name", [PACKAGE_PROMO, DISCOUNT_PROMO])
      .is("archived_at", null)
      .order("name");
    expect(data).toEqual([
      expect.objectContaining({ name: DISCOUNT_PROMO, kind: "discount", discount_percent: 15, date_basis: "booking" }),
      expect.objectContaining({
        name: PACKAGE_PROMO,
        kind: "package",
        package_nights: 3,
        package_price_cents: 9_000_000,
        min_nights: 2,
        date_basis: "stay",
      }),
    ]);
  });

  test("Se cierra con Esc, con la X y con Cancelar; avisa si hay cambios; el foco queda adentro", async ({ page }) => {
    const url = `/dashboard/${hotelId}/rooms?tab=promos&nuevo=1`;
    const dialog = page.getByRole("dialog", { name: "Nueva promo" });
    const closed = /\/rooms\?tab=promos$/;

    // Sin cambios: cierra directo por las tres vías.
    await page.goto(url);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(closed);
    await expect(dialog).toBeHidden();

    await page.goto(url);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("link", { name: "Cerrar", exact: true }).click();
    await expect(page).toHaveURL(closed);

    await page.goto(url);
    await dialog.getByRole("link", { name: "Cancelar", exact: true }).click();
    await expect(page).toHaveURL(closed);

    // El foco arranca adentro y no se escapa con Tab.
    await page.goto(url);
    await expect(dialog.getByLabel(/^Nombre/)).toBeFocused();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }

    // Con cambios: pregunta antes de cerrar.
    await dialog.getByLabel(/^Nombre/).fill("Algo sin guardar");
    await page.keyboard.press("Escape");
    const warning = dialog.getByRole("group", { name: "Cambios sin guardar" });
    await expect(warning).toBeVisible();
    await expect(page).toHaveURL(/nuevo=1/);
    await warning.getByRole("button", { name: "Seguir editando" }).click();
    await expect(warning).toBeHidden();
    await expect(dialog.getByLabel(/^Nombre/)).toHaveValue("Algo sin guardar");
    await dialog.getByRole("link", { name: "Cancelar", exact: true }).click();
    await warning.getByRole("button", { name: "Cerrar sin guardar" }).click();
    await expect(page).toHaveURL(closed);
  });
});
