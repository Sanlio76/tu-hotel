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

test.describe("comercio (POS)", () => {
  test("vende, carga a la habitación, se ve en Recepción y el check-out cierra la cuenta", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );

    const { data: hotel } = await admin
      .from("hotels")
      .select("id, slug, enabled_modules, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id;
    const origModules = hotel!.enabled_modules;
    const origSettings = hotel!.settings;

    const today = new Date();
    const checkIn = plusDays(today, 0);
    const checkOut = plusDays(today, 2);

    // Habitación libre para esas fechas (la primera puede estar ocupada por
    // reservas de prueba manuales en el demo).
    const { data: allRooms } = await admin
      .from("rooms")
      .select("id, code, clean_status")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order");
    const { data: busyLines } = await admin
      .from("booking_rooms")
      .select("room_id")
      .eq("hotel_id", hotelId)
      .in("status", ["pending", "confirmed"])
      .lt("check_in", checkOut)
      .gt("check_out", checkIn);
    const busyRoomIds = new Set((busyLines ?? []).map((l) => l.room_id));
    const room = (allRooms ?? []).find((r) => !busyRoomIds.has(r.id)) ?? null;
    expect(room, "habitación libre para la prueba").toBeTruthy();
    const code = `QA-POS-${Date.now()}`;
    let pointId: string | null = null;
    let guestId: string | null = null;
    let bookingId: string | null = null;

    try {
      // Habilitar Comercio para el demo durante la prueba.
      await admin
        .from("hotels")
        .update({
          enabled_modules: [
            "calendar", "bookings", "reception", "guests", "housekeeping",
            "maintenance", "rooms", "comercio", "reports", "website",
            "settings", "team",
          ],
          settings: {
            ...(origSettings as Record<string, unknown>),
            modules_configured: true,
            pos_charge_requires_pin: false,
            pos_charge_requires_adult: false,
          },
        })
        .eq("id", hotelId);

      // Limpieza de residuos de corridas anteriores con el mismo nombre
      // (incluidas sus ventas/cargos, que si no bloquean el borrado del punto).
      const { data: stalePoints } = await admin
        .from("pos_points")
        .select("id")
        .eq("hotel_id", hotelId)
        .eq("name", "Cafetería E2E");
      for (const stale of stalePoints ?? []) {
        const { data: staleSales } = await admin
          .from("pos_sales")
          .select("id, booking_id")
          .eq("point_id", stale.id);
        for (const s of staleSales ?? []) {
          await admin.from("booking_charges").delete().eq("pos_sale_id", s.id);
          await admin.from("pos_sale_items").delete().eq("sale_id", s.id);
          if (s.booking_id) {
            await admin.from("booking_charges").delete().eq("booking_id", s.booking_id);
            await admin.from("booking_rooms").delete().eq("booking_id", s.booking_id);
            await admin.from("bookings").delete().eq("id", s.booking_id);
          }
        }
        await admin.from("pos_sales").delete().eq("point_id", stale.id);
        await admin.from("pos_products").delete().eq("point_id", stale.id);
        await admin.from("pos_points").delete().eq("id", stale.id);
      }
      await admin
        .from("pos_products")
        .delete()
        .eq("hotel_id", hotelId)
        .in("name", ["Café E2E", "Medialuna E2E"]);

      const pointInsert = await admin
        .from("pos_points")
        .insert({ hotel_id: hotelId, name: "Cafetería E2E" })
        .select("id")
        .single();
      expect(pointInsert.error).toBeNull();
      pointId = pointInsert.data!.id;

      await admin.from("pos_products").insert([
        {
          hotel_id: hotelId,
          point_id: pointId,
          category: "Café",
          name: "Café E2E",
          price_cents: 50000,
        },
        {
          hotel_id: hotelId,
          point_id: pointId,
          category: "Panadería",
          name: "Medialuna E2E",
          price_cents: 30000,
        },
      ]);

      const { data: guest } = await admin
        .from("guests")
        .insert({ hotel_id: hotelId, full_name: "QA Comercio Gómez" })
        .select("id")
        .single();
      guestId = guest!.id;

      const { data: booking } = await admin
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code,
          guest_id: guestId,
          check_in: checkIn,
          check_out: checkOut,
          status: "checked_in",
          total_cents: 300000,
          adults: 2,
          children: 0,
        })
        .select("id")
        .single();
      bookingId = booking!.id;
      const roomLine = await admin.from("booking_rooms").insert({
        booking_id: bookingId,
        hotel_id: hotelId,
        room_id: room!.id,
        check_in: checkIn,
        check_out: checkOut,
        price_cents: 300000,
        status: "confirmed",
      });
      expect(roomLine.error).toBeNull();

      const { enrolledMfa } = await login(
        page,
        DEMO.owner.email,
        DEMO.owner.password,
      );
      expect(enrolledMfa).toBe(false);

      // Vender desde el panel de Comercio.
      await page.goto(`/dashboard/${hotelId}/comercio`);
      await expect(
        page.getByRole("heading", { name: "Comercio" }),
      ).toBeVisible();

      // Pestañas: Productos es otra vista; Vender vuelve a la operación.
      await page.getByRole("link", { name: "Productos", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Productos y puntos de venta" }),
      ).toBeVisible();
      await page.getByRole("link", { name: "Vender", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Vender" })).toBeVisible();

      // «Abrir venta»: pestaña nueva solo para vender, sin menú lateral.
      const [posPage] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("link", { name: /Abrir venta/ }).click(),
      ]);
      await expect(
        posPage.getByRole("heading", { name: "Vender", exact: true }),
      ).toBeVisible({ timeout: 20000 });
      await expect(posPage.getByLabel("Buscar producto")).toBeVisible();
      await expect(
        posPage.getByRole("link", { name: "Comercio", exact: true }),
      ).toHaveCount(0);
      await posPage.getByRole("button", { name: /Pantalla completa/ }).click();
      await posPage.close();

      // Punto de venta con SearchSelect: se escribe el nombre y se elige.
      await page.locator("#pos-point-select").fill("Cafetería E2E");
      await page.getByRole("button", { name: "Cafetería E2E" }).click();

      // Filtro por categoría (chips, etapa 16): solo quedan los productos de esa categoría.
      await page.getByRole("button", { name: "Café", exact: true }).click();
      await expect(page.getByText("Medialuna E2E", { exact: true })).toBeHidden();
      await page.getByRole("button", { name: "Todas", exact: true }).click();

      // Búsqueda de productos por nombre (sin distinguir mayúsculas).
      await page.getByLabel("Buscar producto").fill("medialuna");
      await expect(page.getByText("Café E2E", { exact: true })).toBeHidden();
      await expect(
        page.getByText("Medialuna E2E", { exact: true }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Limpiar búsqueda" }).click();
      await expect(page.getByText("Café E2E", { exact: true })).toBeVisible();

      // Tocar el producto suma 1 al pedido (modo toque, el nuevo default).
      await page.getByText("Café E2E", { exact: true }).first().click();
      for (let i = 0; i < 3; i++) {
        await page.getByText("Medialuna E2E", { exact: true }).first().click();
      }
      // El total está en el panel del pedido y en la barra móvil «Ver pedido»: se toma el primero.
      await expect(page.getByText("$ 1.400").first()).toBeVisible();

      // La lista del pedido permite eliminar una línea por error y volver a agregarla.
      await page
        .getByRole("button", { name: "Eliminar Medialuna E2E del pedido" })
        .click();
      // El total del pedido vive en su formulario (el precio de la tarjeta y la barra móvil también dicen $ 500).
      await expect(page.locator("form").getByText("$ 500", { exact: true }).last()).toBeVisible();
      for (let i = 0; i < 3; i++) {
        await page.getByText("Medialuna E2E", { exact: true }).first().click();
      }
      await expect(page.getByText("$ 1.400").first()).toBeVisible();

      await page.getByRole("button", { name: "Cargar a habitación" }).click();
      // Buscador de huésped en casa: se escribe el n.º de habitación y se elige de la lista.
      await page.getByLabel("Huésped en casa").fill(room!.code);
      const guestOption = page.getByRole("button", { name: new RegExp(code) });
      await expect(guestOption).toBeVisible({ timeout: 20000 });
      // El desplegable flota sobre el panel fijo: clic forzado (el handler es mousedown).
      await guestOption.click({ force: true });
      await expect(page.getByLabel("Huésped en casa")).toHaveValue(
        new RegExp(room!.code),
      );
      await page.getByLabel("Apellido del titular").fill("gomez");
      // Quién pidió y por qué canal: obligatorios (D-189).
      await page.getByLabel("Quién lo pidió").selectOption("titular");
      await page.getByLabel("Por qué canal").selectOption("whatsapp");
      await page
        .getByRole("button", { name: "Confirmar cargo a habitación" })
        .click();

      // Ticket del cargo: dice la habitación cargada (foto en la venta).
      const ticket = page.locator("div.font-mono");
      await expect(ticket).toContainText(
        `Cargado a la habitación: ${room!.code}`,
        { timeout: 20000 },
      );
      await expect(
        page.getByText("Comprobante no válido como factura"),
      ).toBeVisible();
      // Sin email en la reserva no se avisa, y lo dice.
      await expect(page.getByText(/Sin aviso al huésped/)).toBeVisible();

      // Ventas del día (pestaña propia, etapa 16): el buscador encuentra el cargo por apellido.
      await page.goto(
        `/dashboard/${hotelId}/comercio?tab=ventas&q=gomez`,
      );
      await expect(page.getByText(/coincidencias con «gomez»/)).toBeVisible({
        timeout: 20000,
      });
      await expect(
        page.getByText(new RegExp(`Hab\\. ${room!.code}`)),
      ).toBeVisible();

      // Cierre del día: filtros por medio; lo no elegido desaparece y el total suma lo visible.
      await page.goto(`/dashboard/${hotelId}/comercio?tab=ventas`);
      await expect(
        page.getByRole("heading", { name: "Cierre del día" }),
      ).toBeVisible({ timeout: 20000 });
      const chargedRow = page.locator("li", { hasText: "Cargado a habitaciones" });
      await expect(chargedRow).toBeVisible();
      await expect(page.getByRole("button", { name: "Efectivo" })).toBeVisible();
      await page.getByRole("button", { name: "Cargado a habitaciones" }).click();
      await expect(chargedRow).toBeHidden();
      await expect(page.getByText("Total visible")).toBeVisible();
      await page.getByRole("button", { name: "Todos" }).click();
      await expect(chargedRow).toBeVisible();
      // El total del cierre (el banner móvil de «Total de hoy» va primero en el DOM y está oculto en escritorio).
      await expect(page.locator("#cierre-imprimible").getByText("$ 1.400", { exact: true }).last()).toBeVisible();

      // Al imprimir, solo se ve el cierre (formulario limpio).
      await page.emulateMedia({ media: "print" });
      await expect(page.locator("#cierre-imprimible")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Vender" })).toBeHidden();
      await page.emulateMedia({ media: "screen" });

      // Recepción: la cuenta muestra el consumo y el saldo ($3.000 + $1.400).
      await page.goto(`/dashboard/${hotelId}/reception?tab=en-casa&code=${code}`);
      await expect(page.getByText(/Debe \$ ?4\.400/).first()).toBeVisible({
        timeout: 20000,
      });

      // Cobrar: la prueba NO registra pagos. Los pagos son inmutables (trigger
      // payments_no_delete) y cada corrida dejaba una reserva con su pago en el
      // demo (E.146). Se prueba el formulario con un importe inválido.
      // Etapa 3: el pago y el cierre viven en la pantalla propia de check-out.
      const card = page.locator("li", { hasText: code }).first();
      await card.getByRole("link", { name: "Check-out", exact: true }).click();
      await expect(page.getByRole("heading", { name: /Check-out/ })).toBeVisible({
        timeout: 30000,
      });
      const amountInput = page.locator('input[name="amountPesos"]');
      await amountInput.fill("99999");
      await page.getByRole("button", { name: "Registrar pago", exact: true }).click();
      await expect(page.getByText(/en efectivo\?/)).toBeVisible();
      await page.getByRole("button", { name: "Sí, registrar pago" }).click();
      // El error vuelve en línea (sin recargar) y el importe tipeado se conserva.
      await expect(page.getByText(/supera el saldo/)).toBeVisible({ timeout: 20000 });
      await expect(amountInput).toHaveValue("99999");

      // Check-out con saldo pendiente ($4.400): pide motivo, y N° de comprobante.
      await page.goto(`/dashboard/${hotelId}/reception/checkout/${bookingId}`);
      await expect(page.getByText(/Queda un saldo de \$\s?4\.400/)).toBeVisible();
      await page.locator('input[name="balanceReason"]').fill("Prueba E2E sin cobro");
      await page.locator('input[name="invoiceNumber"]').fill("B 0003-00001234");
      await page.getByRole("button", { name: "Hacer check-out" }).first().click();
      await expect(page.getByText("Check-out registrado")).toBeVisible({
        timeout: 20000,
      });

      // Detalle de cuenta: el comprobante cargado.
      await page.goto(`/dashboard/${hotelId}/bookings/cuenta/${bookingId}`);
      await expect(page.getByText("B 0003-00001234")).toBeVisible({
        timeout: 20000,
      });
      await expect(
        page.getByText("Comprobante no válido como factura"),
      ).toBeVisible();
    } finally {
      if (bookingId) {
        // Primero las ventas (FK a la reserva), después la reserva.
        const { data: bookingSales } = await admin
          .from("pos_sales")
          .select("id")
          .eq("booking_id", bookingId);
        // Los cargos apuntan a la venta: van primero.
        await admin.from("booking_charges").delete().eq("booking_id", bookingId);
        for (const s of bookingSales ?? []) {
          await admin.from("pos_sale_items").delete().eq("sale_id", s.id);
        }
        await admin.from("pos_sales").delete().eq("booking_id", bookingId);
        await admin.from("booking_rooms").delete().eq("booking_id", bookingId);
        const { error: bookingDeleteError } = await admin
          .from("bookings")
          .delete()
          .eq("id", bookingId);
        // Si la reserva no se puede borrar (p. ej. quedó un pago), que se vea.
        if (bookingDeleteError) {
          console.error(`comercio.spec: no se pudo borrar ${code}: ${bookingDeleteError.message}`);
        }
      }
      if (pointId) {
        const { data: sales } = await admin
          .from("pos_sales")
          .select("id")
          .eq("point_id", pointId);
        for (const s of sales ?? []) {
          await admin.from("pos_sale_items").delete().eq("sale_id", s.id);
          await admin.from("pos_sales").delete().eq("id", s.id);
        }
        await admin.from("pos_products").delete().eq("point_id", pointId);
        await admin.from("pos_points").delete().eq("id", pointId);
      }
      if (guestId) {
        await admin.from("guests").delete().eq("id", guestId);
      }
      await admin
        .from("hotels")
        .update({ enabled_modules: origModules, settings: origSettings })
        .eq("id", hotelId);
      // El check-out deja la habitación «Por limpiar» (D-190): se restaura.
      await admin.from("rooms").update({ clean_status: room!.clean_status }).eq("id", room!.id);
    }
  });
});
