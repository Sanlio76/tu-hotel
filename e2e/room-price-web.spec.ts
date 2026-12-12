import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
}

function plusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe("precio propio por habitación + seña web", () => {
  test("la seña y el saldo salen del precio propio de la habitación asignada", async ({
    page,
  }) => {
    test.setTimeout(240_000);

    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const originalSettings = hotel!.settings as Record<string, unknown>;

    // Primera habitación activa de la primera categoría activa.
    const { data: category } = await admin
      .from("room_categories")
      .select("id, base_price_cents")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();
    const { data: room } = await admin
      .from("rooms")
      .select("id, code, base_price_cents")
      .eq("hotel_id", hotelId)
      .eq("category_id", category!.id)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();
    const roomId = room!.id as string;
    const originalOverride = room!.base_price_cents as number | null;
    const overrideCents = (category!.base_price_cents as number) + 77700;

    const checkIn = plusDays(30);
    const checkOut = plusDays(32);
    const stamp = Date.now();
    const email = `roomprice-${stamp}@demo.local`;
    let bookingId: string | null = null;

    await admin.from("rooms").update({ base_price_cents: overrideCents }).eq("id", roomId);
    await admin
      .from("hotels")
      .update({
        settings: { ...originalSettings, deposit_percent: 30, deposit_min_cents: 0 },
      })
      .eq("id", hotelId);
    // Bloquear las demás habitaciones de la categoría en esas fechas para que
    // la web asigne esta habitación.
    const { data: otherRooms } = await admin
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("category_id", category!.id)
      .eq("status", "active")
      .neq("id", roomId);
    if ((otherRooms ?? []).length > 0) {
      await admin.from("room_blocks").insert(
        (otherRooms ?? []).map((r) => ({
          hotel_id: hotelId,
          room_id: (r as { id: string }).id,
          check_in: checkIn,
          check_out: checkOut,
          reason: "E2E precio propio",
        })),
      );
    }

    try {
      await page.goto(
        `/h/demo-giraldilla/reservar?checkin=${checkIn}&checkout=${checkOut}&category=${category!.id}`,
      );
      await page.fill('input[name="guestName"]', "QA Precio Propio");
      await page.fill('input[name="guestEmail"]', email);
      await page.getByRole("button", { name: "Enviar solicitud" }).click();
      await expect(page.getByText("Solicitud recibida")).toBeVisible({ timeout: 30000 });

      const { data: booking } = await admin
        .from("bookings")
        .select("id, code, total_cents, deposit_cents, status")
        .eq("hotel_id", hotelId)
        .eq("origin", "web")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();
      bookingId = booking!.id as string;
      const expectedTotal = overrideCents * 2;
      const expectedDeposit = Math.round((expectedTotal * 30) / 100);
      expect(booking!.total_cents).toBe(expectedTotal);
      expect(booking!.deposit_cents).toBe(expectedDeposit);

      // El webhook confirmaría con exactamente ese monto de seña.
      const { error: confirmError } = await admin.rpc("confirm_web_payment", {
        p_booking_id: bookingId,
        p_amount_cents: expectedDeposit,
        p_payment_id: `pay-e2e-${stamp}`,
      });
      expect(confirmError?.message ?? null).toBeNull();

      // El saldo lo consulta un usuario con payments.view (como Recepción).
      const ownerClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false } },
      );
      await ownerClient.auth.signInWithPassword({
        email: process.env.E2E_HOTEL_ADMIN_EMAIL!,
        password: process.env.E2E_HOTEL_ADMIN_PASSWORD!,
      });
      const { data: balance, error: balanceError } = await ownerClient.rpc(
        "booking_balance",
        { p_booking_id: bookingId },
      );
      expect(balanceError?.message ?? null).toBeNull();
      expect(Number(balance)).toBe(expectedTotal - expectedDeposit);
    } finally {
      if (bookingId) {
        // Los pagos son inmutables: la reserva con pago no se puede borrar, así
        // que se cancela (no queda «confirmada» sin habitación).
        await admin.from("booking_rooms").delete().eq("booking_id", bookingId);
        const { error: deleteError } = await admin.from("bookings").delete().eq("id", bookingId);
        if (deleteError) {
          await admin.from("bookings").update({ status: "cancelled" }).eq("id", bookingId);
        }
      }
      await admin.from("guests").delete().eq("email", email);
      await admin.from("room_blocks").delete().eq("hotel_id", hotelId).eq("reason", "E2E precio propio");
      await admin.from("rooms").update({ base_price_cents: originalOverride }).eq("id", roomId);
      await admin.from("hotels").update({ settings: originalSettings }).eq("id", hotelId);
    }
  });
});
