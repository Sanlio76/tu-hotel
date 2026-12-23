import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

test.describe("cargos a la habitación, primera etapa (D-189)", () => {
  test("cargo manual con quién y canal, aviso simulado y PIN reemitido visible una vez en Mi estadía", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, slug, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id;
    const origSettings = hotel!.settings;
    const { data: room } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();

    const today = new Date();
    const out = new Date(today);
    out.setDate(out.getDate() + 2);
    const code = `QA-CARGO-${Date.now()}`;
    let guestId: string | null = null;
    let bookingId: string | null = null;

    try {
      const { data: guest } = await admin
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Cargos Pérez",
          email: `qa-cargos-${Date.now()}@example.test`,
          phone: "+54 9 11 0000-0000",
        })
        .select("id")
        .single();
      guestId = guest!.id;
      const { data: booking } = await admin
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code,
          guest_id: guestId,
          check_in: iso(today),
          check_out: iso(out),
          status: "checked_in",
          total_cents: 200000,
          adults: 1,
          children: 0,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id;
      await admin.from("booking_rooms").insert({
        booking_id: bookingId,
        hotel_id: hotelId,
        room_id: room!.id,
        check_in: iso(today),
        check_out: iso(out),
        price_cents: 200000,
        status: "confirmed",
      });
      // Sin PIN para el cargo manual; se activa después para ver la reemisión.
      await admin
        .from("hotels")
        .update({ settings: { ...origSettings, pos_charge_requires_pin: false, pos_charge_requires_adult: false } })
        .eq("id", hotelId);

      await login(page, DEMO.owner.email, DEMO.owner.password);
      // El consumo se carga desde la Cuenta (misma ficha que abre "Ver cuenta completa").
      await page.goto(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);
      await page.locator("summary", { hasText: "Cargar consumo" }).click();
      const chargeForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Cargar consumo" }) }).first();
      await chargeForm.locator('input[name="description"]').fill("Lavandería QA");
      await chargeForm.locator('input[name="amountPesos"]').fill("1500");
      await chargeForm.getByLabel("Quién lo pidió").selectOption("acompanante");
      await chargeForm.getByLabel("Por qué canal").selectOption("telefono_habitacion");
      await chargeForm.getByRole("button", { name: "Cargar consumo" }).click();
      // El aviso es simulado y lo dice: nunca afirma un envío que no ocurrió.
      await expect(page.getByText(/Cargo registrado\. Aviso al huésped por email simulado/)).toBeVisible({
        timeout: 20000,
      });
      await page.goto(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);
      await expect(page.getByText("(Acompañante · Teléfono de la habitación)").first()).toBeVisible();

      // Reemitir el PIN: con motivo, sin mostrarlo en pantalla.
      await admin
        .from("hotels")
        .update({ settings: { ...origSettings, pos_charge_requires_pin: true, pos_charge_requires_adult: false } })
        .eq("id", hotelId);
      await page.goto(`/dashboard/${hotelId}/reception?tab=en-casa&code=${code}`);
      const card2 = page.locator("li", { hasText: code }).first();
      await card2.getByRole("button", { name: "Abrir código de cargo" }).click();
      await card2.locator('input[name="reason"]').fill("Perdió la tarjeta (QA)");
      await card2.getByRole("button", { name: "Generar código nuevo" }).click();
      await expect(page.getByText(/el huésped lo ve una sola vez en «Mi estadía»/)).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole("button", { name: "Enviar enlace de «Mi estadía» por WhatsApp" })).toBeVisible();
      await expect(page.locator("#charge-pin-card")).toHaveCount(0);

      // Mi estadía: abrir no lo gasta; el botón lo muestra una sola vez.
      const stay = `/h/${hotel!.slug}/mi-estadia/${booking!.checkin_token}`;
      await page.goto(stay);
      await page.goto(stay);
      await page.getByRole("button", { name: "Ver mi código" }).click();
      await expect(page.getByTestId("stay-pin-value")).toHaveText(/^\d{6}$/, { timeout: 20000 });
      await page.goto(stay);
      await expect(page.getByTestId("stay-pin")).toHaveCount(0);
    } finally {
      if (bookingId) {
        await admin.from("booking_charges").delete().eq("booking_id", bookingId);
        await admin.from("booking_rooms").delete().eq("booking_id", bookingId);
        await admin.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await admin.from("guests").delete().eq("id", guestId);
      await admin.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
