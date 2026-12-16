import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function plusDays(base: Date, n: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return iso(d);
}

async function demoHotelId(admin: SupabaseClient): Promise<string> {
  const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
  return hotel!.id as string;
}

/** ¿Está aplicada la 0142 en la base remota? Si no, el E2E se salta. */
async function voidRpcAvailable(admin: SupabaseClient): Promise<boolean> {
  const { error } = await admin.rpc("void_booking_payment", {
    p_payment_id: "00000000-0000-4000-8000-000000000000",
    p_reason: "motivo de prueba",
  });
  if (!error) return true;
  return !/Could not find the function/i.test(error.message);
}

test.describe("anular pagos desde la cuenta de la reserva (M13)", () => {
  test("un pago se anula con motivo, queda «Anulado» y el saldo vuelve", async ({ page }) => {
    test.setTimeout(120_000);
    const admin = serviceClient();
    test.skip(!(await voidRpcAvailable(admin)), "La migración 0142 no está aplicada en la base remota.");

    const hotelId = await demoHotelId(admin);
    const offset = 4000 + Math.floor(Math.random() * 2000);
    const today = new Date();

    const { data: guest } = await admin
      .from("guests")
      .insert({ hotel_id: hotelId, full_name: `QA Anulación ${Date.now()}` })
      .select("id")
      .single();
    const { data: booking } = await admin
      .from("bookings")
      .insert({
        hotel_id: hotelId,
        code: `QA-VOID-${Date.now()}`,
        guest_id: guest!.id,
        check_in: plusDays(today, offset),
        check_out: plusDays(today, offset + 2),
        total_cents: 100000,
        status: "confirmed",
      })
      .select("id")
      .single();
    const bookingId = booking!.id;

    const { data: payment } = await admin
      .from("payments")
      .insert({
        hotel_id: hotelId,
        booking_id: bookingId,
        amount_cents: 40000,
        currency: "ARS",
        method: "cash",
        type: "deposit",
      })
      .select("id")
      .single();
    expect(payment).toBeTruthy();

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);

      await expect(page.getByTestId("pending-balance")).toHaveText(/\$\s*600/);
      await expect(page.getByRole("button", { name: "Anular", exact: true })).toBeVisible();

      // Abre el diálogo, motivo y confirmación (ConfirmSubmit en dos pasos).
      await page.getByRole("button", { name: "Anular", exact: true }).click();
      await page.getByPlaceholder("Motivo de la anulación").fill("Error de tipeo");
      await page.getByRole("button", { name: "Anular pago" }).click();
      await page.getByRole("button", { name: "Sí, anular pago" }).click();

      await expect(page.getByText("Pago anulado.")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("pending-balance")).toHaveText(/\$\s*1\.000/);
      await expect(page.getByText(/Anulado: Error de tipeo/)).toBeVisible();

      // La base: original + reversal, neto 0.
      const { data: payments } = await admin
        .from("payments")
        .select("type, amount_cents, reverses_payment_id")
        .eq("booking_id", bookingId);
      const reversal = payments!.find((p) => p.type === "reversal");
      expect(reversal).toBeTruthy();
      expect(reversal!.amount_cents).toBe(-40000);
      expect(reversal!.reverses_payment_id).toBe(payment!.id);
      expect(payments!.reduce((s, p) => s + p.amount_cents, 0)).toBe(0);
    } finally {
      await admin.from("bookings").update({ status: "cancelled" }).eq("id", bookingId);
    }
  });
});
