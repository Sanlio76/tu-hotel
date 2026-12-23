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

let hotelId: string | null = null;
let rateId: string | null = null;
let original: {
  usd_rate_kind: string;
  usd_alert_margin_percent: number;
  usd_manual_cents: number | null;
  usd_manual_at: string | null;
} | null = null;
let originalReference: number | null = null;

test.afterEach(async () => {
  // Restaura siempre la configuración del hotel demo y la referencia de la tarifa.
  if (hotelId && original) await admin.from("hotels").update(original).eq("id", hotelId);
  if (rateId) await admin.from("rates").update({ reference_usd_cents: originalReference }).eq("id", rateId);
  original = null;
  rateId = null;
});

test.describe("aviso por dólar (D-199, E.132)", () => {
  test("referencia en dólares y cotización a mano: avisa y sugiere sin cambiar el precio", async ({ page }) => {
    test.setTimeout(90_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, usd_rate_kind, usd_alert_margin_percent, usd_manual_cents, usd_manual_at")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id;
    original = {
      usd_rate_kind: hotel!.usd_rate_kind,
      usd_alert_margin_percent: hotel!.usd_alert_margin_percent,
      usd_manual_cents: hotel!.usd_manual_cents,
      usd_manual_at: hotel!.usd_manual_at,
    };
    const { data: rate } = await admin
      .from("rates")
      .select("id, name, night_cents, reference_usd_cents")
      .eq("hotel_id", hotelId)
      .is("archived_at", null)
      .order("name")
      .limit(1)
      .single();
    rateId = rate!.id;
    originalReference = rate!.reference_usd_cents;

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas`);
    // «Para todo el hotel» (etapa 14): una tarjeta «Aviso por dólar» que
    // abre el panel aparte; la verificación es la misma, adentro del panel.
    await page.getByRole("link", { name: "Ver" }).click();
    const section = page.getByRole("dialog", { name: "Aviso por dólar" });
    await expect(section).toBeVisible();

    // Cotización a mano: $1000 por dólar (más nueva que la de la fuente).
    await section.getByLabel(/Cotización a mano/).fill("1000");
    await section.getByRole("button", { name: "Cargar cotización" }).click();
    // Guardar recarga la página de Tarifas; al final de la suite completa tarda más de 10 s
    // (E.149: la captura de la falla mostraba la página todavía cargando).
    const SAVE_TIMEOUT = 30_000;
    await expect(page.getByText("Cotización a mano guardada")).toBeVisible({ timeout: SAVE_TIMEOUT });
    await page.getByRole("link", { name: "Ver" }).click();
    await expect(
      page.getByRole("dialog", { name: "Aviso por dólar" }).getByTestId("usd-quote"),
    ).toContainText("cargado a mano");
    // El panel del aviso tapa la lista: cerrarlo antes de abrir la tarifa.
    await page.getByRole("dialog", { name: "Aviso por dólar" }).getByRole("link", { name: "Cerrar" }).click();
    await expect(page.getByRole("dialog", { name: "Aviso por dólar" })).toHaveCount(0);

    // Referencia: el doble del precio actual en dólares → desactualizada (−50 %).
    const referenceUsd = (rate!.night_cents / 100 / 1000) * 2;
    // La referencia se carga en el panel de la tarifa (sin un Guardar por fila en el aviso).
    await page.getByRole("link", { name: rate!.name, exact: true }).click();
    const panel = page.getByRole("dialog", { name: rate!.name });
    await panel.getByLabel(`Referencia en dólares de ${rate!.name}`).fill(String(referenceUsd));
    await panel.getByRole("button", { name: "Guardar referencia" }).click();
    await expect(page.getByText("Los precios no cambiaron")).toBeVisible({ timeout: SAVE_TIMEOUT });
    await page.getByRole("link", { name: "Ver" }).click();
    const usdPanel = page.getByRole("dialog", { name: "Aviso por dólar" });
    await expect(usdPanel.getByRole("listitem", { name: `Dólar ${rate!.name}` })).toContainText(
      "Desactualizada: -50 %",
    );

    // El precio sigue igual.
    const { data: after } = await admin.from("rates").select("night_cents").eq("id", rateId).single();
    expect(after!.night_cents).toBe(rate!.night_cents);
  });

  test("derivar la referencia desde el precio actual: guarda el equivalente en dólares sin tocar el precio", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, usd_rate_kind, usd_alert_margin_percent, usd_manual_cents, usd_manual_at")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id;
    original = {
      usd_rate_kind: hotel!.usd_rate_kind,
      usd_alert_margin_percent: hotel!.usd_alert_margin_percent,
      usd_manual_cents: hotel!.usd_manual_cents,
      usd_manual_at: hotel!.usd_manual_at,
    };
    const { data: rate } = await admin
      .from("rates")
      .select("id, name, night_cents, reference_usd_cents")
      .eq("hotel_id", hotelId)
      .is("archived_at", null)
      .order("name")
      .limit(1)
      .single();
    rateId = rate!.id;
    originalReference = rate!.reference_usd_cents;
    // Sin referencia previa: el botón la deriva desde el precio actual.
    await admin.from("rates").update({ reference_usd_cents: null }).eq("id", rateId);

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas`);
    await page.getByRole("link", { name: "Ver" }).click();
    const section = page.getByRole("dialog", { name: "Aviso por dólar" });
    await expect(section).toBeVisible();
    // Cotización a mano $1000 (más nueva que la de la fuente: manda esta).
    await section.getByLabel(/Cotización a mano/).fill("1000");
    await section.getByRole("button", { name: "Cargar cotización" }).click();
    await expect(page.getByText("Cotización a mano guardada")).toBeVisible({
      timeout: 30_000,
    });

    await page.getByRole("link", { name: rate!.name, exact: true }).click();
    const panel = page.getByRole("dialog", { name: rate!.name });
    await panel
      .getByRole("button", { name: "Usar el precio actual como referencia" })
      .click();
    await expect(page.getByText(/Referencia derivada del precio actual/)).toBeVisible({
      timeout: 30_000,
    });

    const expectedUsdCents = Math.max(100, Math.round(rate!.night_cents / 100_000) * 100);
    const { data: after } = await admin
      .from("rates")
      .select("night_cents, reference_usd_cents")
      .eq("id", rateId)
      .single();
    expect(after!.reference_usd_cents).toBe(expectedUsdCents);
    expect(after!.night_cents).toBe(rate!.night_cents);
  });
});
