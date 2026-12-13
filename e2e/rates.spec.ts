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
let hotelId: string | null = null;
let originalWeekend: { weekend_nights: number[]; mixed_stay_rule: string } | null = null;

test.afterEach(async () => {
  // Limpieza siempre (aunque la prueba falle o se corte por tiempo): la
  // habitación vuelve a la tarifa de su categoría y la tarifa de prueba se archiva.
  if (createdRoomId) {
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
  if (hotelId && originalWeekend) {
    await admin.from("hotels").update(originalWeekend).eq("id", hotelId);
  }
  createdRoomId = null;
  createdRateName = null;
  originalWeekend = null;
});

test.describe("tarifas (D-199, E.129)", () => {
  test("crear una tarifa, asignarla a una habitación y verla en Habitaciones y en la reserva nueva", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    hotelId = hotel!.id;

    // Una habitación activa sin precio propio ni tarifa propia.
    const { data: room } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .is("base_price_cents", null)
      .is("extra_guest_cents", null)
      .is("rate_id", null)
      .order("sort_order", { ascending: false })
      .limit(1)
      .single();
    expect(room).toBeTruthy();

    const name = `QA Tarifa E2E ${Date.now()}`;
    createdRateName = name;

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/rates`);
    await expect(page.getByRole("heading", { name: "Tarifas", level: 1 })).toBeVisible();

    // Crear.
    await page.getByText("Nueva tarifa", { exact: true }).click();
    const createForm = page.locator("form", { has: page.getByRole("button", { name: "Crear tarifa" }) });
    await createForm.getByLabel("Nombre").fill(name);
    await createForm.getByLabel(/^Por noche \(\$\)/).fill("23456");
    await createForm.getByLabel("Fin de semana, por noche ($)").fill("34567");
    await createForm.getByRole("button", { name: "Crear tarifa" }).click();
    await expect(page.getByText(`Tarifa «${name}» creada`)).toBeVisible();
    await expect(page.getByRole("listitem", { name: `Tarifa ${name}` })).toContainText("Sin uso");
    await expect(page.getByRole("listitem", { name: `Tarifa ${name}` })).toContainText(
      /Fin de semana: \$\s?34\.567/,
    );

    // Asignar a la habitación (grupo de una).
    createdRoomId = room!.id;
    await page.getByText("Asignar tarifa", { exact: true }).click();
    const assignForm = page.locator("form", { has: page.getByRole("button", { name: "Asignar" }) });
    await assignForm.getByRole("combobox", { name: "Tarifa a asignar" }).click();
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await assignForm.getByRole("checkbox", { name: `Habitación ${room!.code}`, exact: true }).check();
    await assignForm.getByRole("button", { name: "Asignar" }).click();
    await expect(page.getByText("Tarifa asignada")).toBeVisible();
    await expect(page.getByRole("listitem", { name: `Tarifa ${name}` })).toContainText(
      `Habitaciones: ${room!.code}`,
    );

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

  test("fin de semana: el hotel elige las noches y la regla de estadía mixta (E.130)", async ({
    page,
  }) => {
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
    await page.goto(`/dashboard/${hotelId}/rates`);
    const section = page.locator("section", {
      has: page.getByRole("heading", { name: "Fin de semana" }),
    });
    await section.getByRole("checkbox", { name: "Domingo" }).check();
    await section.getByRole("radio", { name: "Toda la estadía a precio de semana" }).check();
    await section.getByRole("button", { name: "Guardar fin de semana" }).click();
    await expect(page.getByText("Fin de semana guardado")).toBeVisible();
    await expect(section).toContainText("domingo");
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
