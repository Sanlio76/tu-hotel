import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

function plusDays(base: Date, n: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return iso(d);
}

test.describe("calendario", () => {
  test("muestra la reserva online y la del panel en timeline y por habitación", async ({
    page,
  }) => {
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );

    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const { data: room } = await admin
      .from("rooms")
      .select("id, code, category_id")
      .eq("hotel_id", hotel!.id)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();
    expect(room).toBeTruthy();

    const today = new Date();
    const webIn = plusDays(today, 10);
    const webOut = plusDays(today, 12);
    const panelIn = plusDays(today, 30);
    const panelOut = plusDays(today, 32);
    const webEmail = `qa-cal-web-${Date.now()}@demo.local`;
    const panelEmail = `qa-cal-panel-${Date.now()}@demo.local`;

    let webBookingId: string | null = null;
    let panelBookingId: string | null = null;

    try {
      // Reserva online (misma RPC pública que el sitio).
      const created = await anon.rpc("create_web_booking", {
        p_hotel_id: hotel!.id,
        p_check_in: webIn,
        p_check_out: webOut,
        p_category_id: room!.category_id,
        p_rooms: 1,
        p_guest_name: "QA Calendario Web",
        p_guest_email: webEmail,
        p_guest_phone: "",
        p_adults: 1,
      });
      expect(created.error).toBeNull();
      webBookingId = created.data as string;

      const { enrolledMfa } = await login(
        page,
        DEMO.owner.email,
        DEMO.owner.password,
      );
      expect(enrolledMfa).toBe(false);

      // Reserva creada desde el panel (formulario real).
      await page.goto(`/dashboard/${hotel!.id}/bookings/new`);
      await expect(
        page.getByRole("heading", { name: "Nueva reserva" }),
      ).toBeVisible();
      await page.fill('input[name="guestName"]', "QA Calendario Panel");
      await page.fill('input[name="guestEmail"]', panelEmail);
      await page.fill('input[name="checkIn"]', panelIn);
      await page.fill('input[name="checkOut"]', panelOut);
      await page.check(`input[name="roomId"][value="${room!.id}"]`);
      await page.getByRole("button", { name: "Crear reserva" }).click();
      await expect(page.getByText("QA Calendario Panel").first()).toBeVisible();

      const { data: panelBooking } = await admin
        .from("bookings")
        .select("id")
        .eq("guest_id", (
          await admin.from("guests").select("id").eq("email", panelEmail).single()
        ).data!.id)
        .maybeSingle();
      panelBookingId = panelBooking?.id ?? null;

      // Timeline: ambas barras aparecen en el rango que las cubre.
      await page.goto(
        `/dashboard/${hotel!.id}/calendar?start=${webIn}&days=30`,
      );
      await expect(
        page.getByRole("heading", { name: "Calendario" }),
      ).toBeVisible();
      await expect(
        page.getByText("QA Calendario Web").filter({ visible: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByText("QA Calendario Panel").filter({ visible: true }).first(),
      ).toBeVisible();

      // Vista por habitación: cada reserva en la lista de su mes.
      await page.goto(
        `/dashboard/${hotel!.id}/calendar?view=room&room=${room!.id}&month=${webIn.slice(0, 7)}`,
      );
      await expect(
        page.getByText("QA Calendario Web").filter({ visible: true }).first(),
      ).toBeVisible();

      await page.goto(
        `/dashboard/${hotel!.id}/calendar?view=room&room=${room!.id}&month=${panelIn.slice(0, 7)}`,
      );
      await expect(
        page.getByText("QA Calendario Panel").filter({ visible: true }).first(),
      ).toBeVisible();
    } finally {
      for (const id of [webBookingId, panelBookingId]) {
        if (!id) continue;
        await admin.from("booking_rooms").delete().eq("booking_id", id);
        await admin.from("bookings").delete().eq("id", id);
      }
      await admin.from("guests").delete().in("email", [webEmail, panelEmail]);
    }
  });
});
