import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function plus(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
}

type Cleanup = {
  hotelId: string;
  origSettings: unknown;
  roomId: string;
  roomClean: string;
  bookingIds: string[];
  guestId: string | null;
  ticketId: string | null;
};

const admin = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false },
    },
  );

test.describe("recepción: no-show, check-out y daños (D-190)", () => {
  let cleanup: Cleanup | null = null;

  // La limpieza va aparte: si el test se corta por tiempo, el `finally` no llega a correr.
  test.afterEach(async () => {
    if (!cleanup) return;
    const db = admin();
    const c = cleanup;
    cleanup = null;
    for (const id of c.bookingIds) {
      await db.from("booking_charges").delete().eq("booking_id", id);
      await db.from("booking_rooms").delete().eq("booking_id", id);
      await db.from("bookings").delete().eq("id", id);
    }
    if (c.ticketId)
      await db.from("maintenance_tickets").delete().eq("id", c.ticketId);
    if (c.guestId) await db.from("guests").delete().eq("id", c.guestId);
    await db
      .from("rooms")
      .update({ clean_status: c.roomClean })
      .eq("id", c.roomId);
    await db
      .from("hotels")
      .update({ settings: c.origSettings })
      .eq("id", c.hotelId);
  });

  test("no-show con motivo y deshacer; check-out deja «Por limpiar»; daño posterior con incidencia", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id;
    const origSettings = hotel!.settings;
    // Habitaciones libres en las fechas de la prueba. Antes se tomaban «las dos
    // últimas», pero en el demo todas tienen el mismo orden: a veces tocaba una
    // ocupada (p. ej. con un huésped en casa), la línea no se creaba y el
    // check-out no tenía habitación que marcar (fallo intermitente, E.147).
    const { data: roomList } = await db
      .from("rooms")
      .select("id, code, clean_status")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("code", { ascending: true });
    const { data: busyLines } = await db
      .from("booking_rooms")
      .select("room_id, check_in, check_out")
      .eq("hotel_id", hotelId)
      .in("status", ["pending", "confirmed"])
      .lte("check_in", plus(302))
      .gte("check_out", plus(-1));
    const freeBetween = (roomId: string, from: number, to: number) =>
      !(busyLines ?? []).some(
        (l) => l.room_id === roomId && l.check_in < plus(to) && l.check_out > plus(from),
      );
    const roomB = roomList!.find((r) => freeBetween(r.id, -1, 0))!;
    const roomA = roomList!.find((r) => r.id !== roomB?.id && freeBetween(r.id, 300, 302))!;
    expect(roomB, "ninguna habitación libre de ayer a hoy").toBeTruthy();
    expect(roomA, "ninguna habitación libre en +300 días").toBeTruthy();

    const stamp = Date.now();
    const codeNs = `QA-NS-${stamp}`;
    const codeOut = `QA-OUT-${stamp}`;
    const c: Cleanup = {
      hotelId,
      origSettings,
      roomId: roomB.id,
      roomClean: roomB.clean_status,
      bookingIds: [],
      guestId: null,
      ticketId: null,
    };
    cleanup = c;

    async function makeBooking(
      code: string,
      roomId: string,
      status: string,
      from: number,
      to: number,
    ) {
      const { data, error } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code,
          guest_id: c.guestId,
          check_in: plus(from),
          check_out: plus(to),
          status,
          total_cents: 0,
          adults: 1,
          children: 0,
        })
        .select("id")
        .single();
      expect(error).toBeNull();
      c.bookingIds.push(data!.id);
      const { error: lineError } = await db.from("booking_rooms").insert({
        booking_id: data!.id,
        hotel_id: hotelId,
        room_id: roomId,
        check_in: plus(from),
        check_out: plus(to),
        price_cents: 0,
        status: "confirmed",
      });
      // Sin línea, el check-out no tiene habitación que marcar «Por limpiar».
      expect(lineError).toBeNull();
      return data!.id as string;
    }

    const { data: guest } = await db
      .from("guests")
      .insert({
        hotel_id: hotelId,
        full_name: "QA Recepción Daño",
        email: `qa-dano-${stamp}@example.test`,
      })
      .select("id")
      .single();
    c.guestId = guest!.id;
    await db
      .from("hotels")
      .update({
        settings: {
          ...origSettings,
          checkout_marks_dirty: true,
          post_checkout_charge_days: 7,
        },
      })
      .eq("id", hotelId);
    // Fechas lejanas para no chocar con reservas del demo.
    await makeBooking(codeNs, roomA.id, "confirmed", 300, 302);
    const outId = await makeBooking(codeOut, roomB.id, "checked_in", -1, 0);
    await db.from("rooms").update({ clean_status: "clean" }).eq("id", roomB.id);

    await login(page, DEMO.owner.email, DEMO.owner.password);

    // No-show: pide motivo y confirmación; después se deshace.
    await page.goto(`/dashboard/${hotelId}/bookings?q=${codeNs}`);
    const row = page.locator(`#booking-${codeNs}`);
    await row.getByRole("button", { name: new RegExp(`Acciones de la reserva ${codeNs}`) }).click();
    await row.locator("summary", { hasText: "Marcar como no show" }).click();
    await row.getByLabel("Motivo del no-show").fill("No llegó ni avisó (QA)");
    await row.getByRole("button", { name: "Confirmar no-show" }).click();
    await expect(page.getByText(/No-show registrado/)).toBeVisible({
      timeout: 20000,
    });

    await page.goto(`/dashboard/${hotelId}/bookings?q=${codeNs}`);
    const rowAfter = page.locator(`#booking-${codeNs}`);
    await rowAfter.getByRole("button", { name: new RegExp(`Acciones de la reserva ${codeNs}`) }).click();
    await rowAfter.locator("summary", { hasText: "Deshacer no-show" }).click();
    await rowAfter
      .getByLabel("Motivo para deshacer el no-show")
      .fill("Llegó de madrugada (QA)");
    await rowAfter.getByRole("button", { name: "Volver a confirmada" }).click();
    await expect(page.getByText(/No-show deshecho/)).toBeVisible({
      timeout: 20000,
    });

    // Check-out desde Recepción: la habitación queda «Por limpiar».
    await page.goto(
      `/dashboard/${hotelId}/reception?tab=salidas&code=${codeOut}`,
    );
    const card = page.locator("li", { hasText: codeOut }).first();
    await card.getByRole("link", { name: "Check-out", exact: true }).click();
    await page.getByRole("button", { name: "Hacer check-out" }).first().click();
    await expect(page.getByText("Check-out registrado")).toBeVisible({
      timeout: 20000,
    });
    const { data: roomAfter } = await db
      .from("rooms")
      .select("clean_status")
      .eq("id", roomB.id)
      .single();
    expect(roomAfter!.clean_status).toBe("dirty");

    // Daño descubierto después: incidencia de esa habitación y cargo a la cuenta finalizada.
    const { data: ticket } = await db
      .from("maintenance_tickets")
      .insert({
        hotel_id: hotelId,
        room_id: roomB.id,
        description: "QA lámpara rota",
      })
      .select("id")
      .single();
    c.ticketId = ticket!.id;
    await page.goto(`/dashboard/${hotelId}/bookings/cuenta/${outId}`);
    const form = page.getByTestId("post-checkout-charge");
    await form.locator("summary").click();
    await form.locator('select[name="ticketId"]').selectOption(c.ticketId!);
    await form.locator('input[name="description"]').fill("Lámpara QA");
    await form.locator('input[name="amountPesos"]').fill("4500");
    await form
      .locator('input[name="reason"]')
      .fill("Limpieza la encontró rota (QA)");
    await form
      .getByRole("button", { name: "Cargar a la cuenta finalizada" })
      .click();
    await expect(
      page.getByText(
        /Cargo posterior registrado\. Aviso al huésped por email simulado/,
      ),
    ).toBeVisible({
      timeout: 20000,
    });
    await expect(
      page.getByText(/Lámpara QA \(posterior al check-out\)/),
    ).toBeVisible();
  });
});
