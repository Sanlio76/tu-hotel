import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

test.describe("Mi estadía: PIN del check-in (Paquete 24, Paso 2)", () => {
  test("check-in → ver PIN una vez → sin PIN → reemisión → una vez más", async ({ page }) => {
    test.setTimeout(180_000);
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, slug, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const origSettings = (hotel!.settings ?? {}) as Record<string, unknown>;

    const today = new Date();
    const out = new Date(today);
    out.setDate(out.getDate() + 2);
    const code = `QA-PIN-${Date.now()}`;
    let guestId: string | null = null;
    let bookingId: string | null = null;
    let token: string | null = null;

    try {
      const { data: guest } = await admin
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Pin Inicial",
          email: `qa-pin-${Date.now()}@example.test`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await admin
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code,
          guest_id: guestId,
          check_in: iso(today),
          check_out: iso(out),
          status: "confirmed",
          total_cents: 100000,
          adults: 1,
          children: 0,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;
      token = booking!.checkin_token as string;
      await admin.from("booking_guests").insert({
        hotel_id: hotelId,
        booking_id: bookingId,
        position: 1,
        full_name: "QA Pin Inicial",
      });
      const { data: room } = await admin
        .from("rooms")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("status", "active")
        .order("sort_order")
        .limit(1)
        .single();
      await admin.from("booking_rooms").insert({
        booking_id: bookingId,
        hotel_id: hotelId,
        room_id: room!.id,
        check_in: iso(today),
        check_out: iso(out),
        price_cents: 100000,
        status: "confirmed",
      });
      await admin
        .from("hotels")
        .update({
          settings: {
            ...origSettings,
            guest_checkin_time: "15:00",
            guest_checkout_time: "11:00",
            pos_charge_requires_pin: true,
          },
        })
        .eq("id", hotelId);

      // Check-in desde Reservas: recepción ve el PIN en la tarjeta.
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/bookings?status=confirmed&q=${code}`);
      const card = page.locator("li", { hasText: code }).first();
      await expect(card).toBeVisible({ timeout: 30_000 });
      await card.getByRole("link", { name: "Check-in", exact: true }).click();
      await page.getByRole("button", { name: "Hacer check-in" }).first().click();
      await expect(page.locator("#charge-pin-card")).toBeVisible({ timeout: 30_000 });
      const pinRecepcion = (await page.locator("#charge-pin-card").innerText()).match(/\d{6}/)?.[0];
      expect(pinRecepcion).toBeTruthy();

      // La migración 0131 (pendiente al emitir) todavía no está aplicada en este
      // entorno: se siembra el pendiente como lo va a dejar la función nueva.
      await admin
        .from("bookings")
        .update({ charge_pin_pending: pinRecepcion, charge_pin_pending_at: new Date().toISOString() })
        .eq("id", bookingId);

      // El huésped lo ve una sola vez, con los horarios en el resumen.
      const stay = `/h/${slug}/mi-estadia/${token}`;
      await page.goto(stay);
      await expect(page.getByText(/15:00/)).toBeVisible();
      await expect(page.getByText(/11:00/)).toBeVisible();
      await page.getByRole("button", { name: "Ver mi código" }).click();
      await expect(page.getByTestId("stay-pin-value")).toHaveText(pinRecepcion!);

      // Segunda visita: ya no hay PIN para ver; el portal explica la reemisión.
      await page.goto(stay);
      await expect(page.getByTestId("stay-pin-value")).toHaveCount(0);
      await expect(page.getByTestId("stay-pin-gone")).toBeVisible();
      await expect(page.getByTestId("stay-pin-gone")).toContainText(/pedí uno nuevo en recepción/);

      // El huésped renueva su código solo (0146): se muestra una vez y difiere del anterior.
      await page.getByRole("button", { name: "Renovar mi código" }).click();
      await page.getByRole("button", { name: "Sí, generar uno nuevo" }).click();
      await expect(page.getByTestId("stay-pin-value")).toHaveText(/^\d{6}$/, { timeout: 20000 });
      await expect(page.getByTestId("stay-pin-value")).not.toHaveText(pinRecepcion!);
      await page.goto(stay);
      await expect(page.getByTestId("stay-pin-value")).toHaveCount(0);
      await expect(page.getByTestId("stay-pin-gone")).toBeVisible();
      // M15 (0148): junto al botón se muestra la hora de la última renovación.
      await expect(page.getByTestId("guest-pin-last-renewal")).toContainText(/Última renovación/);

      // Recepción reemite con motivo (ya existe, auditado) y el huésped lo ve otra vez.
      await page.goto(`/dashboard/${hotelId}/reception?tab=en-casa&code=${code}`);
      const casa = page.locator("li", { hasText: code }).first();
      await expect(casa).toBeVisible({ timeout: 30_000 });
      // Etapa 1: la reemisión vive en la zona «Código», colapsada hasta abrirla.
      await casa.getByRole("button", { name: "Abrir código de cargo" }).click();
      await casa.locator('input[name="reason"]').fill("Perdió la tarjeta (QA)");
      await casa.getByRole("button", { name: "Generar código nuevo" }).click();
      await expect(page.getByText(/el huésped lo ve una sola vez en «Mi estadía»/)).toBeVisible({
        timeout: 30_000,
      });

      await page.goto(stay);
      await page.getByRole("button", { name: "Ver mi código" }).click();
      await expect(page.getByTestId("stay-pin-value")).toHaveText(/^\d{6}$/, { timeout: 20_000 });
      await page.goto(stay);
      await expect(page.getByTestId("stay-pin-value")).toHaveCount(0);
      await expect(page.getByTestId("stay-pin-gone")).toBeVisible();

      // M15 (0148): al llegar al tope no hay botón y se muestra el límite; la
      // reemisión de recepción ya reinició el contador (botón de vuelta).
      await admin
        .from("bookings")
        .update({ guest_pin_renewals_count: 5, guest_pin_last_renewed_at: new Date().toISOString() })
        .eq("id", bookingId);
      await page.goto(stay);
      await expect(page.getByText(/Llegaste al límite de renovaciones/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Renovar mi código" })).toHaveCount(0);
      await expect(page.getByTestId("guest-pin-last-renewal")).toBeVisible();

      // M15: con el interruptor apagado tampoco hay botón (solo recepción).
      await admin.from("bookings").update({ guest_pin_renewals_count: 0 }).eq("id", bookingId);
      await admin
        .from("hotels")
        .update({ settings: { ...origSettings, guest_pin_renewal_enabled: false } })
        .eq("id", hotelId);
      await page.goto(stay);
      await expect(page.getByTestId("stay-pin-gone")).toContainText(/pedí uno nuevo en recepción/);
      await expect(page.getByRole("button", { name: "Renovar mi código" })).toHaveCount(0);
    } finally {
      if (bookingId) {
        await admin.from("booking_guests").delete().eq("booking_id", bookingId);
        await admin.from("booking_charges").delete().eq("booking_id", bookingId);
        await admin.from("booking_rooms").delete().eq("booking_id", bookingId);
        await admin.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await admin.from("guests").delete().eq("id", guestId);
      await admin.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
