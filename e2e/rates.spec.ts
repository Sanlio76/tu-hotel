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

let createdRoomId: string | null = null;
let createdRateName: string | null = null;
let extraCreatedRateNames: string[] = [];
let originalRoom: {
  id: string;
  rate_id: string | null;
  base_price_cents: number | null;
  extra_guest_cents: number | null;
} | null = null;

/**
 * Habitación activa para la prueba, sin depender del estado demo: guarda su
 * tarifa/precio originales, los limpia (la prueba parte sin tarifa propia) y
 * `afterEach` los restaura. Hace falta desde que el demo quedó con una tarifa
 * aplicada a todas las habitaciones (incidente que motiva el Paquete 27).
 */
async function pickRoomForRateTest(hotelId: string) {
  const { data: room } = await admin
    .from("rooms")
    .select("id, code, rate_id, base_price_cents, extra_guest_cents")
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: false })
    .limit(1)
    .single();
  expect(room).toBeTruthy();
  originalRoom = {
    id: room!.id,
    rate_id: room!.rate_id as string | null,
    base_price_cents: room!.base_price_cents as number | null,
    extra_guest_cents: room!.extra_guest_cents as number | null,
  };
  createdRoomId = room!.id;
  await admin
    .from("rooms")
    .update({ rate_id: null, base_price_cents: null, extra_guest_cents: null })
    .eq("id", room!.id);
  return room!;
}
let hotelId: string | null = null;
let originalWeekend: { weekend_nights: number[]; mixed_stay_rule: string } | null = null;

test.afterEach(async () => {
  // Limpieza siempre (aunque la prueba falle o se corte por tiempo): la
  // habitación vuelve a su tarifa/precio originales y las tarifas de prueba se archivan.
  if (originalRoom) {
    await admin
      .from("rooms")
      .update({
        rate_id: originalRoom.rate_id,
        base_price_cents: originalRoom.base_price_cents,
        extra_guest_cents: originalRoom.extra_guest_cents,
      })
      .eq("id", originalRoom.id);
  } else if (createdRoomId) {
    await admin.from("rooms").update({ rate_id: null }).eq("id", createdRoomId);
  }
  if (hotelId && createdRateName) {
    await admin
      .from("rates")
      .update({ archived_at: new Date().toISOString() })
      .eq("hotel_id", hotelId)
      .eq("name", createdRateName)
      .is("archived_at", null);
  }
  if (hotelId && extraCreatedRateNames.length > 0) {
    await admin
      .from("rates")
      .update({ archived_at: new Date().toISOString() })
      .eq("hotel_id", hotelId)
      .in("name", extraCreatedRateNames)
      .is("archived_at", null);
  }
  if (hotelId && originalWeekend) {
    await admin.from("hotels").update(originalWeekend).eq("id", hotelId);
  }
  createdRoomId = null;
  createdRateName = null;
  extraCreatedRateNames = [];
  originalRoom = null;
  originalWeekend = null;
});

test.describe("tarifas (D-199, E.129; pestaña Tarifas del Paquete 20)", () => {
  test("crear una tarifa, aplicarla a una habitación y verla en la reserva nueva", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id;

    // Una habitación activa sin precio propio ni tarifa propia (se limpia y se restaura).
    const room = await pickRoomForRateTest(hotel!.id);

    const name = `QA Tarifa E2E ${Date.now()}`;
    createdRateName = name;

    await login(page, DEMO.owner.email, DEMO.owner.password);
    // La ruta vieja lleva a la pestaña Tarifas.
    await page.goto(`/dashboard/${hotelId}/rates`);
    await expect(page).toHaveURL(/\/rooms\?tab=tarifas/);
    await expect(page.getByRole("heading", { name: "Alojamiento y tarifas", level: 1 })).toBeVisible();

    // Crear desde el botón principal: se abre el panel lateral.
    await page.getByRole("link", { name: "+ Nueva tarifa" }).click();
    const createPanel = page.getByRole("dialog", { name: "Nueva tarifa" });
    await createPanel.getByLabel("Nombre").fill(name);
    await createPanel.getByLabel("Entre semana, por noche ($)").fill("23456");
    await createPanel.getByLabel("Fin de semana, por noche ($)").fill("34567");
    await createPanel.getByRole("button", { name: "Crear tarifa" }).click();
    await expect(page.getByText(`Tarifa «${name}» creada`)).toBeVisible();
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(row).toContainText("Sin uso");
    await expect(row).toContainText(/\$\s?34\.567/);

    // Aplicar a la habitación desde el panel de la tarifa.
    createdRoomId = room!.id;
    await page.getByRole("link", { name, exact: true }).click();
    const panel = page.getByRole("dialog", { name });
    await panel.getByRole("checkbox", { name: `Habitación ${room!.code}`, exact: true }).check();
    await panel.getByRole("button", { name: "Aplicar a lo marcado" }).click();
    // Si la habitación ya usaba otra tarifa (efectiva), pide confirmación (Paquete 27).
    const confirmApply = panel.getByRole("button", { name: "Sí, aplicar igual" });
    try {
      await expect(confirmApply).toBeVisible({ timeout: 3_000 });
      await expect(panel.getByText(/ya usa/)).toBeVisible();
      await confirmApply.click();
    } catch {
      // Sin conflicto: el primer clic ya aplicó.
    }
    await expect(page.getByText("Tarifa asignada")).toBeVisible();
    await expect(
      page.getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) }),
    ).toContainText("1 habitación");

    // Auditado.
    const { data: audit } = await admin
      .from("audit_log")
      .select("action")
      .eq("hotel_id", hotelId)
      .eq("entity", "rate")
      .gte("created_at", new Date(Date.now() - 5 * 60_000).toISOString());
    expect((audit ?? []).map((a) => a.action)).toEqual(expect.arrayContaining(["create", "assign"]));

    // La reserva nueva muestra el precio de la tarifa.
    await page.goto(`/dashboard/${hotelId}/bookings/new?roomId=${room!.id}`);
    await expect(page.getByText(`(${name})`).first()).toBeVisible();
    await expect(page.getByText(/23\.456/).first()).toBeVisible();
    await expect(page.getByText(/fin de semana \$34\.567/).first()).toBeVisible();
  });

  test("aplicar sobre una habitación con otra tarifa: diálogo, cancelar no aplica y confirmar sí (Paquete 27)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, currency")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id;

    // Habitación libre de precio/tarifa propios; la siembra le pone la tarifa origen.
    const room = await pickRoomForRateTest(hotel!.id);

    const stamp = Date.now();
    const originName = `QA Conflicto Origen ${stamp}`;
    const targetName = `QA Conflicto Destino ${stamp}`;
    extraCreatedRateNames = [originName, targetName];
    const currency = (hotel!.currency as string | null) ?? "ARS";
    const { data: origin } = await admin
      .from("rates")
      .insert({
        hotel_id: hotelId,
        name: originName,
        night_cents: 1_111_100,
        extra_guest_cents: 0,
        currency,
      })
      .select("id")
      .single();
    const { data: target } = await admin
      .from("rates")
      .insert({
        hotel_id: hotelId,
        name: targetName,
        night_cents: 2_222_200,
        extra_guest_cents: 0,
        currency,
      })
      .select("id")
      .single();
    expect(origin).toBeTruthy();
    expect(target).toBeTruthy();
    await admin.from("rooms").update({ rate_id: origin!.id }).eq("id", room!.id);

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas`);

    // Texto fijo (paso 2) y uso visible en la lista (paso 4).
    await expect(
      page.getByText(/Cada habitación usa una sola tarifa\. Cargá el precio de entre semana/),
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({ has: page.getByRole("link", { name: originName, exact: true }) }),
    ).toContainText(`(${room!.code})`);

    await page.getByRole("link", { name: targetName, exact: true }).click();
    const panel = page.getByRole("dialog", { name: targetName });
    await panel.getByRole("checkbox", { name: `Habitación ${room!.code}`, exact: true }).check();
    await panel.getByRole("button", { name: "Aplicar a lo marcado" }).click();

    // Diálogo: lista la habitación y las dos tarifas (paso 1).
    const question = panel.getByText(/ya usa/);
    await expect(question).toBeVisible();
    await expect(question).toContainText(originName);
    await expect(question).toContainText(targetName);
    await expect(question).toContainText(room!.code);

    // Cancelar: no aplica nada.
    await panel.getByRole("button", { name: "Cancelar" }).click();
    await expect(question).toBeHidden();
    const { data: afterCancel } = await admin
      .from("rooms")
      .select("rate_id")
      .eq("id", room!.id)
      .single();
    expect(afterCancel!.rate_id).toBe(origin!.id);

    // Confirmar: aplica la tarifa destino.
    await panel.getByRole("button", { name: "Aplicar a lo marcado" }).click();
    await expect(panel.getByText(/ya usa/)).toBeVisible();
    await panel.getByRole("button", { name: "Sí, aplicar igual" }).click();
    await expect(page.getByText("Tarifa asignada")).toBeVisible({ timeout: 30_000 });

    const { data: after } = await admin.from("rooms").select("rate_id").eq("id", room!.id).single();
    expect(after!.rate_id).toBe(target!.id);
    await expect(
      page.getByRole("row").filter({ has: page.getByRole("link", { name: targetName, exact: true }) }),
    ).toContainText(`(${room!.code})`);
  });

  test("archivar tarifa: en uso se ve deshabilitado con el conteo y accesos directos; sin uso archiva (M4)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, currency")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id;
    const room = await pickRoomForRateTest(hotel!.id);

    const name = `QA Archivar ${Date.now()}`;
    extraCreatedRateNames = [name];
    const currency = (hotel!.currency as string | null) ?? "ARS";
    const { data: rate } = await admin
      .from("rates")
      .insert({ hotel_id: hotelId, name, night_cents: 3_333_300, extra_guest_cents: 0, currency })
      .select("id")
      .single();
    expect(rate).toBeTruthy();
    await admin.from("rooms").update({ rate_id: rate!.id }).eq("id", room.id);

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas`);
    const row = page
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name, exact: true }) });
    await expect(row).toContainText(`(${room.code})`);

    // Acceso directo desde la lista: el código abre la habitación.
    await row.getByRole("link", { name: String(room.code), exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`tab=habitaciones.*edit=${room.id}`));
    await expect(page.getByRole("dialog", { name: `Habitación ${room.code}` })).toBeVisible({
      timeout: 20_000,
    });

    // En uso: Archivar siempre visible pero deshabilitado, con el conteo.
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas&edit=${rate!.id}`);
    const panel = page.getByRole("dialog", { name });
    await expect(panel.getByRole("button", { name: "Archivar esta tarifa" })).toBeDisabled();
    await expect(
      panel.getByText(/Está en uso en 0 tipos y 1 habitación: asigná otra tarifa antes/),
    ).toBeVisible();

    // Sin uso: archiva con confirmación (baja lógica).
    await admin.from("rooms").update({ rate_id: null }).eq("id", room.id);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas&edit=${rate!.id}`);
    const panel2 = page.getByRole("dialog", { name });
    const archiveButton = panel2.getByRole("button", { name: "Archivar esta tarifa" });
    await expect(archiveButton).toBeEnabled();
    await archiveButton.click();
    await expect(panel2.getByText(/¿Archivar/)).toBeVisible();
    await panel2.getByRole("button", { name: "Sí, archivar" }).click();
    await expect(page.getByText("Tarifa archivada")).toBeVisible({ timeout: 30_000 });

    const { data: after } = await admin
      .from("rates")
      .select("archived_at")
      .eq("id", rate!.id)
      .single();
    expect(after!.archived_at).toBeTruthy();
  });

  test("fin de semana: el hotel elige las noches y la regla de estadía mixta (E.130)", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, weekend_nights, mixed_stay_rule")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id;
    originalWeekend = {
      weekend_nights: hotel!.weekend_nights as number[],
      mixed_stay_rule: hotel!.mixed_stay_rule as string,
    };

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas`);
    const section = page.getByRole("region", { name: "Qué días cuentan como fin de semana" });
    await section.getByRole("link", { name: "Cambiar" }).click();
    await section.getByRole("checkbox", { name: "Domingo" }).check();
    await section.getByRole("radio", { name: "Toda la estadía a precio de semana" }).check();
    await section.getByRole("button", { name: "Guardar fin de semana" }).click();
    // Guardar redirige dos veces (/rates → /rooms?tab=tarifas) y la pestaña puede consultar el dólar:
    // con la suite completa en marcha la respuesta llegó a tardar más de 10 s.
    await expect(page.getByText("Fin de semana guardado")).toBeVisible({ timeout: 30_000 });
    await expect(section).toContainText("vie a dom");
    await expect(section).toContainText("toda la estadía a precio de semana");

    const { data: after } = await admin
      .from("hotels")
      .select("weekend_nights, mixed_stay_rule")
      .eq("id", hotelId)
      .single();
    expect(after!.weekend_nights).toContain(7);
    expect(after!.mixed_stay_rule).toBe("all_weekday");
  });
});
