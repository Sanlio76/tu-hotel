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
    // Recorre seis pantallas: con la corrida completa, 30 s no alcanzan.
    test.setTimeout(90_000);
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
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
      // Con tipo de habitación: la reserva web lo pide.
      .not("category_id", "is", null)
      .order("sort_order")
      .limit(1)
      .single();
    expect(room).toBeTruthy();

    const today = new Date();
    const webIn = plusDays(today, 10);
    const webOut = plusDays(today, 12);
    const panelIn = plusDays(today, 30);
    const panelOut = plusDays(today, 32);
    // Nombres únicos por corrida: un resto de una corrida cortada con el mismo
    // nombre dispara el aviso de «posible huésped ya registrado».
    const stamp = Date.now();
    const webEmail = `qa-cal-web-${stamp}@demo.local`;
    const panelEmail = `qa-cal-panel-${stamp}@demo.local`;
    const webName = `QA Calendario Web ${stamp}`;
    const panelName = `QA Calendario Panel ${stamp}`;

    let webBookingId: string | null = null;
    let panelBookingId: string | null = null;

    try {
      // Reserva online (misma RPC que usa el servidor del sitio, 0104).
      const created = await admin.rpc("create_web_booking_server", {
        p_hotel_id: hotel!.id,
        p_check_in: webIn,
        p_check_out: webOut,
        p_category_id: room!.category_id,
        p_rooms: 1,
        p_guest_name: webName,
        p_guest_email: webEmail,
        p_guest_phone: "",
        p_adults: 1,
        p_ip: null,
      });
      expect(created.error).toBeNull();
      webBookingId = created.data as string;
      // La web asigna la primera habitación libre de la categoría: puede no ser
      // `room` si el demo tiene esas fechas ocupadas o bloqueadas.
      const { data: webLine } = await admin
        .from("booking_rooms")
        .select("room_id")
        .eq("booking_id", webBookingId)
        .single();
      const webRoomId = webLine!.room_id as string;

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
      await page.fill('input[name="guestName"]', panelName);
      await page.fill('input[name="guestEmail"]', panelEmail);
      await page.fill('input[name="checkIn"]', panelIn);
      await page.fill('input[name="checkOut"]', panelOut);
      await page.check(`input[name="roomId"][value="${room!.id}"]`);
      await page.getByRole("button", { name: "Crear reserva" }).click();
      // Esperar a que el alta termine (redirect a la lista) antes de buscar
      // el huésped por email: sin esto, con el servidor cargado la consulta
      // puede correr antes de que la reserva exista.
      await expect(page).toHaveURL(/\/bookings\?ok=/, { timeout: 30_000 });
      await expect(page.getByText(panelName).first()).toBeVisible();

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
        page.getByText(webName).filter({ visible: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByText(panelName).filter({ visible: true }).first(),
      ).toBeVisible();

      // Vista por habitación: cada reserva en la lista de su mes.
      await page.goto(
        `/dashboard/${hotel!.id}/calendar?view=room&room=${webRoomId}&month=${webIn.slice(0, 7)}`,
      );
      await expect(
        page.getByText(webName).filter({ visible: true }).first(),
      ).toBeVisible();

      await page.goto(
        `/dashboard/${hotel!.id}/calendar?view=room&room=${room!.id}&month=${panelIn.slice(0, 7)}`,
      );
      await expect(
        page.getByText(panelName).filter({ visible: true }).first(),
      ).toBeVisible();

      // Clic en la barra: abre el panel rápido y «Abrir reserva» va directo a
      // la ficha/cuenta de ESA reserva (no a la lista con ancla).
      await page.getByText(panelName).filter({ visible: true }).first().click();
      const dialog = page.locator('[role="dialog"]', { hasText: panelName });
      await expect(dialog.getByRole("link", { name: "Abrir reserva" })).toBeVisible({
        timeout: 20_000,
      });
      await dialog.getByRole("link", { name: "Abrir reserva" }).click();
      await expect(page).toHaveURL(
        new RegExp(`/bookings/cuenta/${panelBookingId}$`),
      );
      await expect(page.getByText(panelName).first()).toBeVisible();
    } finally {
      for (const id of [webBookingId, panelBookingId]) {
        if (!id) continue;
        await admin.from("booking_rooms").delete().eq("booking_id", id);
        await admin.from("bookings").delete().eq("id", id);
      }
      await admin.from("guests").delete().in("email", [webEmail, panelEmail]);
    }
  });

  let cleanupRooms: (() => Promise<void>) | null = null;
  test.afterEach(async () => {
    if (cleanupRooms) await cleanupRooms();
    cleanupRooms = null;
  });

  test("clic y arrastre en celdas libres precargan la reserva nueva", async ({ page }) => {
    test.setTimeout(180_000);
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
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
      // Con tipo de habitación: la reserva web lo pide.
      .not("category_id", "is", null)
      .order("sort_order")
      .limit(1)
      .single();
    expect(room).toBeTruthy();

    const today = new Date();
    const start = plusDays(today, 90);
    const dayA = plusDays(today, 92);
    const dayB = plusDays(today, 94);

    // 80 habitaciones de prueba (T01..T80) para buscar la "47" entre muchas.
    const testCodes = Array.from({ length: 80 }, (_, i) =>
      `T${String(i + 1).padStart(2, "0")}`,
    );
    await admin.from("rooms").delete().in("code", testCodes);
    // Se borran al final AUNQUE la prueba falle (E.150): si quedaban, rompían otras pruebas.
    cleanupRooms = async () => {
      await admin.from("rooms").delete().eq("hotel_id", hotel!.id).in("code", testCodes);
    };
    await admin.from("rooms").insert(
      testCodes.map((code, i) => ({
        hotel_id: hotel!.id,
        category_id: room!.category_id,
        code,
        sort_order: 900 + i,
      })),
    );
    const { data: room47 } = await admin
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotel!.id)
      .eq("code", "T47")
      .single();

    await login(page, DEMO.owner.email, DEMO.owner.password);
    await page.goto(`/dashboard/${hotel!.id}/calendar?start=${start}&days=14`);
    await expect(page.getByRole("heading", { name: "Calendario" })).toBeVisible();

    // Clic en una celda libre: habitación y fechas precargadas (salida = día siguiente).
    await page
      .locator(`a[href*="/bookings/new"][href*="roomId=${room!.id}"][href*="checkIn=${dayA}"]`)
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Nueva reserva" })).toBeVisible();
    await expect(page.locator('input[name="checkIn"]')).toHaveValue(dayA);
    await expect(page.locator('input[name="checkOut"]')).toHaveValue(plusDays(today, 93));
    await expect(
      page.locator(`input[name="roomId"][value="${room!.id}"]`),
    ).toBeChecked();

    // Arrastre sobre celdas libres de la misma habitación: rango completo precargado.
    // Reintenta en la MISMA página (E.150): si se arrastra antes de que termine de hidratarse, el
    // arrastre no se registra; el reintento llega cuando ya está lista.
    await page.goto(`/dashboard/${hotel!.id}/calendar?start=${start}&days=14`);
    await expect(async () => {
      const cellA = page.locator(
        `a[href*="/bookings/new"][href*="roomId=${room!.id}"][href*="checkIn=${dayA}"]`,
      ).first();
      const cellB = page.locator(
        `a[href*="/bookings/new"][href*="roomId=${room!.id}"][href*="checkIn=${dayB}"]`,
      ).first();
      await expect(cellA).toBeVisible();
      await expect(cellB).toBeVisible();
      const boxA = await cellA.boundingBox();
      const boxB = await cellB.boundingBox();
      expect(boxA && boxB).toBeTruthy();
      await page.mouse.move(boxA!.x + boxA!.width / 2, boxA!.y + boxA!.height / 2);
      await page.mouse.down();
      // Cruza cada celda explícitamente: un salto largo puede pasar por encima
      // de las celdas estrechas sin disparar mouseenter en Chromium.
      for (const day of [plusDays(today, 93), dayB]) {
        const cell = page.locator(
          `a[href*="/bookings/new"][href*="roomId=${room!.id}"][href*="checkIn=${day}"]`,
        ).first();
        const box = await cell.boundingBox();
        expect(box).toBeTruthy();
        await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2, { steps: 6 });
      }
      await page.mouse.up();
      await expect(page.getByRole("heading", { name: "Nueva reserva" })).toBeVisible({
        timeout: 10_000,
      });
    }).toPass({ timeout: 60_000 });
    await expect(page.locator('input[name="checkIn"]')).toHaveValue(dayA);
    await expect(page.locator('input[name="checkOut"]')).toHaveValue(plusDays(today, 95));

    // Vista por habitación: SearchSelect encuentra la "47" escribiendo "47".
    await page.goto(`/dashboard/${hotel!.id}/calendar?view=room&month=${start.slice(0, 7)}`);
    // Por rol: al abrirse, la lista de opciones tiene el mismo nombre accesible que el buscador.
    const roomSearch = page.getByRole("combobox", { name: "Buscar habitación del calendario" });
    await expect(roomSearch).toBeVisible();
    // Reintenta: si se escribe antes de que la página termine de hidratarse, el texto se pierde.
    await expect(async () => {
      await roomSearch.fill("47");
      await expect(page.getByRole("button", { name: /T47/ })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole("button", { name: /T47/ }).click();
    await page.getByRole("button", { name: "Ver", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`room=${room47!.id}`));

    // Nueva reserva: el buscador de habitaciones encuentra la "47" y oculta las demás.
    await page.goto(`/dashboard/${hotel!.id}/bookings/new`);
    await page.getByLabel("Buscar habitación").fill("47");
    await expect(page.locator("li", { hasText: "T47" })).toBeVisible();
    await expect(page.locator("li", { hasText: "Habitación 101" })).toBeHidden();
  });
});
