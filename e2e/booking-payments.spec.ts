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

/** ¿Está aplicada la 0141 en la base remota? Si no, el E2E se salta. */
async function paymentRpcAvailable(admin: SupabaseClient): Promise<boolean> {
  const { error } = await admin.rpc("register_booking_payment", {
    p_booking_id: "00000000-0000-4000-8000-000000000000",
    p_amount_cents: 1,
    p_method: "cash",
  });
  if (!error) return true;
  return !/Could not find the function/i.test(error.message);
}

async function cancelBookingQuietly(admin: SupabaseClient, bookingId: string): Promise<void> {
  await admin.from("bookings").update({ status: "cancelled" }).eq("id", bookingId);
}

test.describe("registrar pagos al tomar la reserva y después (M12)", () => {
  test("nueva reserva: registrar una seña al crear deja el pago deposit y no cambia el estado", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const admin = serviceClient();
    test.skip(!(await paymentRpcAvailable(admin)), "La migración 0141 no está aplicada en la base remota.");

    const hotelId = await demoHotelId(admin);
    const { data: room } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order", { ascending: true })
      .limit(1)
      .single();
    expect(room).toBeTruthy();

    const offset = 3000 + Math.floor(Math.random() * 2000);
    const today = new Date();
    const checkIn = plusDays(today, offset);
    const checkOut = plusDays(today, offset + 2);
    const guestName = `QA Pago ${Date.now()}`;

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/bookings/new?checkIn=${checkIn}&checkOut=${checkOut}&roomId=${room!.id}`);

      await page.getByPlaceholder("Nombre completo").fill(guestName);
      await expect(page.getByTestId("new-booking-total")).toBeVisible();

      // Bloque «Registrar pago ahora»: seña con importe.
      await page.getByRole("radio", { name: "Seña" }).check();
      await page.locator('input[name="paymentAmountPesos"]').fill("10");
      await page.locator('select[name="paymentMethod"]').selectOption("transfer");
      // Confirmación previa con importe y método (ConfirmSubmit en dos pasos).
      await page.getByRole("button", { name: "Crear reserva" }).click();
      await expect(page.getByText(/registrar un pago de/)).toBeVisible();
      await page.getByRole("button", { name: "Sí, crear y registrar el pago" }).click();

      await page.waitForURL(/\/bookings\?ok=/, { timeout: 30_000 });

      // La reserva recién creada: por el nombre del huésped.
      const { data: byGuest } = await admin
        .from("guests")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("full_name", guestName)
        .maybeSingle();
      expect(byGuest).toBeTruthy();
      const { data: created } = await admin
        .from("bookings")
        .select("id, status, payments(amount_cents, type, method)")
        .eq("hotel_id", hotelId)
        .eq("guest_id", byGuest!.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      expect(created).toBeTruthy();
      expect(created!.status).toBe("confirmed");
      const payments = created!.payments as Array<{ amount_cents: number; type: string; method: string }>;
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ amount_cents: 1000, type: "deposit", method: "transfer" });

      await cancelBookingQuietly(admin, created!.id);
    } finally {
      // Limpieza defensiva: cancelar la reserva creada si quedó sin cancelar.
      const { data: byGuest } = await admin
        .from("guests")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("full_name", guestName)
        .maybeSingle();
      if (byGuest) {
        const { data: created } = await admin
          .from("bookings")
          .select("id")
          .eq("hotel_id", hotelId)
          .eq("guest_id", byGuest.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (created) await cancelBookingQuietly(admin, created.id);
      }
    }
  });

  test("cuenta de la reserva: «Total pendiente» precarga el saldo y lo registra como full", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const admin = serviceClient();
    test.skip(!(await paymentRpcAvailable(admin)), "La migración 0141 no está aplicada en la base remota.");

    const hotelId = await demoHotelId(admin);
    const offset = 3000 + Math.floor(Math.random() * 2000);
    const today = new Date();
    const checkIn = plusDays(today, offset);
    const checkOut = plusDays(today, offset + 2);

    const { data: guest } = await admin
      .from("guests")
      .insert({ hotel_id: hotelId, full_name: `QA Cuenta ${Date.now()}` })
      .select("id")
      .single();
    const { data: booking } = await admin
      .from("bookings")
      .insert({
        hotel_id: hotelId,
        code: `QA-CUENTA-${Date.now()}`,
        guest_id: guest!.id,
        check_in: checkIn,
        check_out: checkOut,
        total_cents: 250000,
        status: "confirmed",
      })
      .select("id")
      .single();
    const bookingId = booking!.id;

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);

      await expect(page.getByTestId("pending-balance")).toHaveText(/\$\s*2\.500/);
      await expect(page.getByRole("button", { name: /Total pendiente/ })).toBeVisible();

      await page.getByRole("button", { name: /Total pendiente/ }).click();
      await expect(page.locator('input[name="amountPesos"]')).toHaveValue("2500.00");
      await page.locator('select[name="method"]').selectOption("cash");
      // Confirmación previa con importe y método (ConfirmSubmit en dos pasos).
      await page.getByRole("button", { name: "Registrar pago", exact: true }).click();
      await expect(page.getByText(/Registrar un pago de/)).toBeVisible();
      await page.getByRole("button", { name: "Sí, registrar pago" }).click();

      await expect(page.getByText("Pago registrado.")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("pending-balance")).toHaveText(/\$\s*0$/);

      const { data: payments } = await admin
        .from("payments")
        .select("amount_cents, type, method")
        .eq("booking_id", bookingId);
      expect(payments).toHaveLength(1);
      expect(payments![0]).toMatchObject({ amount_cents: 250000, type: "full", method: "cash" });
    } finally {
      await cancelBookingQuietly(admin, bookingId);
    }
  });

  test("posible duplicado: la seña elegida se preserva al confirmar la ficha existente", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const admin = serviceClient();
    test.skip(!(await paymentRpcAvailable(admin)), "La migración 0141 no está aplicada en la base remota.");

    const hotelId = await demoHotelId(admin);
    const { data: room } = await admin
      .from("rooms")
      .select("id, code")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order", { ascending: true })
      .limit(1)
      .single();
    expect(room).toBeTruthy();

    const stamp = Date.now();
    const existingName = `QA Duplicado ${stamp}`;
    const phone = "1100000000";
    const { data: existingGuest, error: guestError } = await admin
      .from("guests")
      .insert({
        hotel_id: hotelId,
        full_name: existingName,
        email: `qa-dup-a-${stamp}@demo.local`,
        phone,
      })
      .select("id")
      .single();
    expect(guestError).toBeNull();

    const offset = 3100 + Math.floor(Math.random() * 2000);
    const today = new Date();
    const checkIn = plusDays(today, offset);
    const checkOut = plusDays(today, offset + 2);
    let createdBookingId: string | null = null;

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/bookings/new?checkIn=${checkIn}&checkOut=${checkOut}&roomId=${room!.id}`);
      await page.getByPlaceholder("Nombre completo").fill(existingName);
      await page.getByPlaceholder("Email (opcional)").fill(`qa-dup-b-${stamp}@demo.local`);
      await page.locator('input[name="guestPhone"]').fill(phone);
      await expect(page.getByTestId("new-booking-total")).toBeVisible();
      await page.getByRole("radio", { name: "Seña" }).check();
      await page.locator('input[name="paymentAmountPesos"]').fill("10");
      await page.locator('select[name="paymentMethod"]').selectOption("transfer");
      await page.getByRole("button", { name: "Crear reserva" }).click();
      await page.getByRole("button", { name: "Sí, crear y registrar el pago" }).click();

      // Aviso de posible duplicado: la seña elegida debe sobrevivir a la confirmación.
      // .first(): el teléfono de prueba puede matchear otras fichas QA; la nuestra
      // tiene dos motivos (nombre + teléfono) y ordena primero.
      await expect(page.getByRole("button", { name: "Usar esta ficha para la reserva" }).first()).toBeVisible({
        timeout: 30_000,
      });
      await page.getByRole("button", { name: "Usar esta ficha para la reserva" }).first().click();
      await page.waitForURL(/\/bookings\?ok=/, { timeout: 30_000 });

      const { data: booking } = await admin
        .from("bookings")
        .select("id, status, payments(amount_cents, type, method)")
        .eq("hotel_id", hotelId)
        .eq("guest_id", existingGuest!.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();
      createdBookingId = booking!.id as string;
      expect(booking!.status).toBe("confirmed");
      const payments = booking!.payments as Array<{ amount_cents: number; type: string; method: string }>;
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ amount_cents: 1000, type: "deposit", method: "transfer" });
    } finally {
      if (createdBookingId) await cancelBookingQuietly(admin, createdBookingId);
    }
  });
});
