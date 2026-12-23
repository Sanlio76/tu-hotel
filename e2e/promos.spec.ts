import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PROMO = `QA Promo ${Date.now()}`;
const SPECIAL = `QA Fecha ${Date.now()}`;
let hotelId: string | null = null;

function isoPlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.afterEach(async () => {
  // Limpieza siempre: la promo y la fecha especial de prueba quedan archivadas.
  if (!hotelId) return;
  const now = new Date().toISOString();
  await admin.from("promos").update({ archived_at: now }).eq("hotel_id", hotelId).eq("name", PROMO).is("archived_at", null);
  await admin
    .from("stay_restrictions")
    .update({ archived_at: now })
    .eq("hotel_id", hotelId)
    .eq("name", SPECIAL)
    .is("archived_at", null);
});

test.describe("promos y estadía mínima (D-199, E.131)", () => {
  test("crear una promo, verla en la web pública y archivarla; fecha especial con estadía mínima", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    hotelId = hotel!.id;

    // Solo para estadías lejanas, para no tocar precios de fechas cercanas.
    const startsOn = isoPlus(200);
    const endsOn = isoPlus(203);

    await login(page, DEMO.owner.email, DEMO.owner.password);
    // La ruta vieja lleva a la pestaña Promos.
    await page.goto(`/dashboard/${hotelId}/rates/promos`);
    await expect(page).toHaveURL(/\/rooms\?tab=promos/);
    await expect(page.getByRole("link", { name: /^Promos/ })).toHaveAttribute("aria-current", "page");

    await page.getByRole("link", { name: "+ Nueva promo" }).click();
    const form = page.getByRole("dialog", { name: "Nueva promo" });
    await form.getByLabel(/^Nombre/).fill(PROMO);
    await form.getByRole("radio", { name: /Descuento/ }).check();
    // La etiqueta del tipo incluye la opción «Descuento (%)»: se busca el campo numérico.
    await form.getByRole("spinbutton", { name: "Descuento (%)" }).fill("10");
    await form.getByLabel(/^Desde/).fill(startsOn);
    await form.getByLabel(/^Hasta/).fill(endsOn);
    await form.getByRole("button", { name: "Crear promo" }).click();
    await expect(page.getByText(`Promo «${PROMO}» guardada`)).toBeVisible();
    const promoLink = page.getByRole("link", { name: `Promo ${PROMO}`, exact: true });
    // Con tarjetas (etapa 15) ya no hay fila de tabla: la tarjeta es el ítem.
    const item = page.getByRole("listitem").filter({ has: promoLink });
    await expect(item).toContainText("10 % de descuento");
    await expect(item).toContainText("Próxima");

    const { data: saved } = await admin
      .from("promos")
      .select("kind, discount_percent, date_basis, starts_on, ends_on")
      .eq("hotel_id", hotelId)
      .eq("name", PROMO)
      .is("archived_at", null)
      .single();
    expect(saved).toMatchObject({ kind: "discount", discount_percent: 10, date_basis: "stay", starts_on: startsOn, ends_on: endsOn });

    // La web pública muestra el precio con la promo para esas fechas.
    await page.goto(`/h/demo-giraldilla/reservar?checkin=${isoPlus(201)}&checkout=${isoPlus(203)}`);
    await expect(page.getByText(PROMO).first()).toBeVisible();

    // Fecha especial con estadía mínima (etapa 15): vive en el panel de
    // «Para todo el hotel», al que se entra con «Cambiar».
    await page.goto(`/dashboard/${hotelId}/rooms?tab=promos`);
    await page.getByRole("link", { name: "Cambiar" }).click();
    const minPanel = page.getByRole("dialog", { name: "Estadía mínima" });
    await expect(minPanel).toBeVisible();
    await minPanel.getByLabel("Nombre (p. ej. Fin de año)").fill(SPECIAL);
    await minPanel.getByLabel("Primera noche").fill(isoPlus(300));
    await minPanel.getByLabel("Última noche").fill(isoPlus(301));
    await minPanel.getByLabel("Mínimo de noches", { exact: true }).fill("3");
    await minPanel.getByRole("button", { name: "Agregar fecha especial" }).click();
    await expect(page.getByText("Fecha especial creada")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: "Cambiar" }).click();
    const special = page
      .getByRole("dialog", { name: "Estadía mínima" })
      .getByRole("listitem")
      .filter({ hasText: SPECIAL });
    await expect(special).toContainText("mínimo 3 noches");
    await special.getByRole("button", { name: "Quitar" }).click();
    await expect(page.getByText("Fecha especial quitada")).toBeVisible({ timeout: 30_000 });

    // Archivar la promo desde su panel (con confirmación): vuelve la tarifa normal.
    await promoLink.click();
    const panel = page.getByRole("dialog", { name: PROMO });
    await panel.getByRole("button", { name: "Archivar esta promo" }).click();
    await panel.getByRole("button", { name: "Sí, archivar" }).click();
    await expect(page.getByText("Promo archivada")).toBeVisible({ timeout: 30_000 });
    const { count } = await admin
      .from("promos")
      .select("id", { count: "exact", head: true })
      .eq("hotel_id", hotelId)
      .eq("name", PROMO)
      .is("archived_at", null);
    expect(count).toBe(0);
  });

  test("M9: prioridad acotada a 0–10 (ayuda visible, 10 se guarda y 11 no pasa)", async ({ page }) => {
    test.setTimeout(120_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    hotelId = hotel!.id;
    const name = `QA Prio ${Date.now()}`;
    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/rooms?tab=promos`);
      await page.getByRole("link", { name: "+ Nueva promo" }).click();
      const form = page.getByRole("dialog", { name: "Nueva promo" });
      await form.getByLabel(/^Nombre/).fill(name);
      await form.getByRole("radio", { name: /Descuento/ }).check();
      await form.getByRole("spinbutton", { name: "Descuento (%)" }).fill("10");
      await expect(
        form.getByText("De 0 a 10. Si aplican dos promos, gana la de mayor prioridad"),
      ).toBeVisible();
      const priority = form.getByLabel(/^Prioridad/);
      await expect(priority).toHaveAttribute("min", "0");
      await expect(priority).toHaveAttribute("max", "10");
      await priority.fill("10");
      await form.getByLabel(/^Desde/).fill(isoPlus(200));
      await form.getByLabel(/^Hasta/).fill(isoPlus(203));
      await form.getByRole("button", { name: "Crear promo" }).click();
      await expect(page.getByText(`Promo «${name}» guardada`)).toBeVisible({ timeout: 20_000 });

      // 11 no pasa: el campo queda fuera de rango y la promo sigue con prioridad 10.
      await page.getByRole("link", { name: `Promo ${name}`, exact: true }).click();
      const panel = page.getByRole("dialog", { name });
      const editPriority = panel.getByLabel(/^Prioridad/);
      await editPriority.fill("11");
      const overflow = await editPriority.evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow);
      expect(overflow).toBe(true);
      const { data: saved } = await admin
        .from("promos")
        .select("priority")
        .eq("hotel_id", hotelId)
        .eq("name", name)
        .is("archived_at", null)
        .single();
      expect(saved!.priority).toBe(10);
    } finally {
      await admin
        .from("promos")
        .update({ archived_at: new Date().toISOString() })
        .eq("hotel_id", hotelId)
        .eq("name", name)
        .is("archived_at", null);
    }
  });
});
