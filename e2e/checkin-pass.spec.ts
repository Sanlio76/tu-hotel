import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

test("pase de check-in: sin seña no hay QR; «paga en el hotel» lo habilita (D-186)", async ({ page }) => {
  test.setTimeout(120_000);
  const admin = serviceClient();
  const { data: hotel } = await admin.from("hotels").select("id, slug").eq("slug", "demo-giraldilla").single();
  const hotelId = hotel!.id as string;
  const stamp = Date.now();

  const { data: guest } = await admin
    .from("guests")
    .insert({
      hotel_id: hotelId,
      full_name: `QA Pase ${stamp}`,
      email: `qa-pase-${stamp}@demo.local`,
      phone: "+54 11 5555 0000",
    })
    .select("id")
    .single();
  const { data: booking } = await admin
    .from("bookings")
    .insert({
      hotel_id: hotelId,
      code: `QA-PASE-${stamp}`,
      guest_id: guest!.id,
      check_in: "2044-03-10",
      check_out: "2044-03-12",
      adults: 1,
      origin: "web",
      status: "confirmed",
      total_cents: 100000,
      deposit_cents: 30000,
    })
    .select("id, checkin_token")
    .single();
  const passPath = `/h/${hotel!.slug}/checkin/${booking!.checkin_token}`;

  try {
    // El huésped: sin seña no hay QR, pero puede cargar los datos.
    await page.goto(passPath);
    await expect(page.getByTestId("pass-waiting")).toContainText("se acredite la seña de");
    await expect(page.getByTestId("pass-qr")).toHaveCount(0);
    await page.fill('input[name="guestName1"]', `QA Pase ${stamp}`);
    const doc = page.locator('input[name="documentNumber1"]');
    if (await doc.isVisible()) await doc.fill("30111222");
    await page.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos guardados.", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("pass-qr")).toHaveCount(0);

    // El encargado: ve el estado, marca «paga en el hotel» y manda el email (simulado).
    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/bookings/cuenta/${booking!.id}`);
    await expect(page.getByTestId("pass-status")).toHaveText("QR no habilitado");
    await page.locator("summary", { hasText: "Pago en el hotel" }).click();
    await page.getByPlaceholder("Motivo (queda en la auditoría)").fill("QA: cliente habitual");
    await page.getByRole("button", { name: "Marcar «paga en el hotel»" }).click();
    await expect(page.getByTestId("pass-status")).toHaveText("QR habilitado", { timeout: 30_000 });
    await page.getByRole("button", { name: "Enviar enlace por email" }).click();
    await expect(page.getByText(/Email simulado: todavía no hay proveedor/)).toBeVisible({ timeout: 30_000 });

    const { data: audit } = await admin
      .from("audit_log")
      .select("action, detail")
      .eq("entity_id", booking!.id)
      .in("action", ["pay_at_hotel_on", "pass_sent"]);
    expect(audit?.map((a) => a.action).sort()).toEqual(["pass_sent", "pay_at_hotel_on"]);

    // El huésped ahora ve el QR y puede guardarlo como PDF.
    await page.goto(passPath);
    await expect(page.getByTestId("pass-qr")).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar como PDF" })).toBeVisible();

    // Cancelada: el pase deja de valer.
    await admin.from("bookings").update({ status: "cancelled" }).eq("id", booking!.id);
    await page.goto(passPath);
    await expect(page.getByTestId("pass-qr")).toHaveCount(0);
    await expect(page.getByTestId("pass-waiting")).toContainText("cancelada o vencida");
  } finally {
    await admin.from("booking_guests").delete().eq("booking_id", booking!.id);
    await admin.from("bookings").delete().eq("id", booking!.id);
    await admin.from("guests").delete().eq("id", guest!.id);
  }
});
