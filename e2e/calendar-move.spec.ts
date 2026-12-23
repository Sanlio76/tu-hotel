import { existsSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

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

async function dragSegment(
  page: Page,
  fromText: string,
  fromRoomId: string,
  to: { roomId: string; day: string },
) {
  const segment = page
    .locator(`td[data-room-id="${fromRoomId}"]`)
    .getByText(fromText, { exact: true })
    .first();
  const target = page.locator(
    `td[data-room-id="${to.roomId}"][data-day="${to.day}"]`,
  );
  // Desplazar primero el destino y después el segmento: las cajas se calculan
  // al final, porque el scroll horizontal mueve el segmento.
  await target.scrollIntoViewIfNeeded();
  await segment.scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  const box = await segment.boundingBox();
  if (!box) throw new Error("segmento sin boundingBox");
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  const tBox = await target.boundingBox();
  if (!tBox) throw new Error("celda destino sin boundingBox");
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(tBox.x + tBox.width / 2, tBox.y + tBox.height / 2, { steps: 12 });
  // Dejar que el último pointermove se procese antes de soltar.
  await page.waitForTimeout(400);
  await page.mouse.up();
}

test.describe("calendario: mover reservas arrastrando", () => {
  test("mover a otra habitación con confirmación, rechazar sobre ocupada y deshacer", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    test.skip(!DEMO.owner.password, "falta E2E_HOTEL_ADMIN_PASSWORD");
    await page.setViewportSize({ width: 1600, height: 1000 });

    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;

    const { data: rooms } = await admin
      .from("rooms")
      .select("id, code, category_id, base_price_cents")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      // Con tipo de habitación: se compara con el precio de su tipo.
      .not("category_id", "is", null)
      .order("sort_order")
      .limit(10);
    expect((rooms ?? []).length).toBeGreaterThanOrEqual(2);
    const roomA = rooms![0];
    const roomB = rooms!.find((r) => r.category_id === roomA.category_id && r.id !== roomA.id) ?? rooms![1];
    const categoryId = roomA.category_id as string;
    const { data: category } = await admin
      .from("room_categories")
      .select("base_price_cents")
      .eq("id", categoryId)
      .single();
    const catBase = category!.base_price_cents as number;
    const originalBOverride = roomB.base_price_cents as number | null;
    const overrideB = catBase + 50000;
    await admin.from("rooms").update({ base_price_cents: overrideB }).eq("id", roomB.id);

    const stamp = Date.now();
    const code1 = `MOV-E2E-${stamp}`;
    const code2 = `MOV-OCC-${stamp}`;
    const d0 = plusDays(40);
    const d1 = plusDays(42);
    const d5 = plusDays(45);
    const d7 = plusDays(47);

    const { data: guest } = await admin
      .from("guests")
      .insert({ hotel_id: hotelId, full_name: "QA Mover Gómez" })
      .select("id")
      .single();
    const guestId = guest!.id as string;

    async function makeBooking(code: string, roomId: string, total: number) {
      const { data: booking } = await admin
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code,
          guest_id: guestId,
          check_in: d0,
          check_out: d1,
          status: "confirmed",
          total_cents: total,
          adults: 1,
          children: 0,
        })
        .select("id")
        .single();
      const bookingId = booking!.id as string;
      await admin.from("booking_rooms").insert({
        booking_id: bookingId,
        hotel_id: hotelId,
        room_id: roomId,
        check_in: d0,
        check_out: d1,
        price_cents: total,
        status: "confirmed",
      });
      return bookingId;
    }

    const booking1Id = await makeBooking(code1, roomA.id as string, catBase * 2);
    const booking2Id = await makeBooking(code2, roomB.id as string, overrideB * 2);
    await admin.from("payments").insert({
      hotel_id: hotelId,
      booking_id: booking1Id,
      amount_cents: 5000,
      method: "cash",
      type: "deposit",
    });

    const startView = plusDays(35);
    try {
      const { enrolledMfa } = await login(page, DEMO.owner.email, DEMO.owner.password);
      expect(enrolledMfa).toBe(false);
      await page.goto(
        `/dashboard/${hotelId}/calendar?view=general&days=30&start=${startView}`,
      );
      await expect(
        page
          .locator(`td[data-room-id="${roomA.id as string}"]`)
          .getByText("QA Mover Gómez", { exact: true })
          .first(),
      ).toBeVisible({ timeout: 30000 });

      // Soltar sobre la habitación ocupada en las mismas fechas: no pasa nada.
      await dragSegment(page, "QA Mover Gómez", roomA.id as string, { roomId: roomB.id as string, day: d0 });
      await page.waitForTimeout(800);
      await expect(page.getByText("Confirmar movimiento")).toHaveCount(0);

      // Mover a la habitación B en fechas libres (+5 días): pide confirmación
      // (hay pago y cambia el precio).
      await dragSegment(page, "QA Mover Gómez", roomA.id as string, { roomId: roomB.id as string, day: d5 });
      await expect(page.getByText("Confirmar movimiento")).toBeVisible({ timeout: 20000 });
      await page.getByLabel(/ya tiene pagos registrados/).check();
      await page.getByRole("button", { name: "Confirmar", exact: true }).click();
      await expect(page.getByText("Reserva movida")).toBeVisible({ timeout: 30000 });

      await expect
        .poll(
          async () => {
            const { data } = await admin
              .from("booking_rooms")
              .select("room_id, check_in, check_out, price_cents")
              .eq("booking_id", booking1Id)
              .maybeSingle();
            return data ? `${data.room_id}|${data.check_in}|${data.check_out}|${data.price_cents}` : null;
          },
          { timeout: 15000 },
        )
        .toBe(`${roomB.id}|${d5}|${d7}|${overrideB * 2}`);

      // Deshacer dentro de los 10 s restaura habitación y fechas.
      await page.getByRole("button", { name: "Deshacer" }).click();
      await expect
        .poll(
          async () => {
            const { data } = await admin
              .from("booking_rooms")
              .select("room_id, check_in")
              .eq("booking_id", booking1Id)
              .maybeSingle();
            return data ? `${data.room_id}|${data.check_in}` : null;
          },
          { timeout: 15000 },
        )
        .toBe(`${roomA.id}|${d0}`);
    } finally {
      // Los pagos son inmutables (trigger): se borran las líneas (la reserva
      // deja de salir en el calendario) y las reservas que quedan sin FK.
      // La que tiene pago no se puede borrar: queda cancelada, para que no
      // sume en Reportes ni en Reservas (E.146).
      for (const bid of [booking1Id, booking2Id]) {
        await admin.from("booking_charges").delete().eq("booking_id", bid);
        await admin.from("booking_rooms").delete().eq("booking_id", bid);
        const { error } = await admin.from("bookings").delete().eq("id", bid);
        if (error) {
          await admin.from("bookings").update({ status: "cancelled" }).eq("id", bid);
        }
      }
      await admin.from("rooms").update({ base_price_cents: originalBOverride }).eq("id", roomB.id);
    }
  });

  test("vista mensual por defecto, navegación de meses y pestañas", async ({ page }) => {
    // E.271: sin timeout propio, el presupuesto global (30 s) empataba con el
    // de cada espera interna y la prueba vencía en la corrida conjunta.
    test.setTimeout(120_000);
    test.skip(!DEMO.owner.password, "falta E2E_HOTEL_ADMIN_PASSWORD");
    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;

    const MONTHS = [
      "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
      "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
    ];
    const now = new Date();
    const titleFor = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotelId}/calendar`);
    await expect(page.getByRole("heading", { name: titleFor(now) }).first()).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator("th[data-col]")).toHaveCount(daysInMonth);
    await expect(page.getByText("Ocupadas", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Mes anterior" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Mes siguiente" })).toBeVisible();

    await page.getByRole("link", { name: "Mes siguiente" }).click();
    await expect(page.getByRole("heading", { name: titleFor(next) }).first()).toBeVisible({
      timeout: 30000,
    });
    expect(page.url()).toContain("days=month");

    await page.getByRole("link", { name: "Mes anterior" }).click();
    await expect(page.getByRole("heading", { name: titleFor(now) }).first()).toBeVisible({
      timeout: 30000,
    });

    await page.getByRole("link", { name: "Una habitación" }).click();
    await expect.poll(() => page.url(), { timeout: 30000 }).toContain("view=room");
    await expect(page.getByRole("heading", { name: titleFor(now) }).first()).toBeVisible({
      timeout: 30000,
    });

    await page.getByRole("link", { name: "Todas las habitaciones" }).click();
    await expect(page.getByRole("heading", { name: titleFor(now) }).first()).toBeVisible({
      timeout: 30000,
    });
  });
});
