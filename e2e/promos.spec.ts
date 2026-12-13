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
    await page.goto(`/dashboard/${hotelId}/rates`);
    await page.getByRole("link", { name: /Promos y estadía mínima/ }).click();
    await expect(page.getByRole("heading", { name: "Promos y estadía mínima" })).toBeVisible();

    await page.getByText("Nueva promo").click();
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Crear promo" }) });
    await form.getByLabel(/^Nombre/).fill(PROMO);
    await form.getByLabel("Tipo").selectOption("discount");
    // La etiqueta del tipo incluye la opción «Descuento (%)»: se busca el campo numérico.
    await form.getByRole("spinbutton", { name: "Descuento (%)" }).fill("10");
    await form.getByLabel(/^Desde/).fill(startsOn);
    await form.getByLabel(/^Hasta/).fill(endsOn);
    await form.getByRole("button", { name: "Crear promo" }).click();
    await expect(page.getByText(`Promo «${PROMO}» guardada`)).toBeVisible();
    const item = page.getByRole("listitem", { name: `Promo ${PROMO}` });
    await expect(item).toContainText("10 % de descuento");
    await expect(item).toContainText("Empieza en");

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

    // Fecha especial con estadía mínima.
    await page.goto(`/dashboard/${hotelId}/rates/promos`);
    await page.getByLabel("Nombre (p. ej. Fin de año)").fill(SPECIAL);
    await page.getByLabel("Primera noche").fill(isoPlus(300));
    await page.getByLabel("Última noche").fill(isoPlus(301));
    await page.getByLabel("Mínimo de noches", { exact: true }).fill("3");
    await page.getByRole("button", { name: "Agregar fecha especial" }).click();
    await expect(page.getByText("Fecha especial creada")).toBeVisible();
    const special = page.getByRole("listitem").filter({ hasText: SPECIAL });
    await expect(special).toContainText("mínimo 3 noches");
    await special.getByRole("button", { name: "Quitar" }).click();
    await expect(page.getByText("Fecha especial quitada")).toBeVisible();

    // Archivar la promo: vuelve la tarifa normal.
    await page.getByRole("listitem", { name: `Promo ${PROMO}` }).getByRole("button", { name: "Archivar" }).click();
    await expect(page.getByText("Promo archivada")).toBeVisible();
    const { count } = await admin
      .from("promos")
      .select("id", { count: "exact", head: true })
      .eq("hotel_id", hotelId)
      .eq("name", PROMO)
      .is("archived_at", null);
    expect(count).toBe(0);
  });
});
