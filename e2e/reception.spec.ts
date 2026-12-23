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

test.describe("recepción: llegadas", () => {
  test("«Llegaron todos» marca a todas las personas y la página se refresca sola", async ({
    page,
  }) => {
    test.setTimeout(240_000);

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
    const hotelId = hotel!.id;

    const today = new Date();
    const stamp = Date.now();
    const code1 = `QA-REC-${stamp}`;
    const code2 = `QA-REC2-${stamp}`;
    const guestIds: string[] = [];
    const bookingIds: string[] = [];
    let origHotelSettings: Record<string, unknown> | null = null;

    async function makeBooking(code: string, guestName: string) {
      const { data: guest } = await admin
        .from("guests")
        .insert({ hotel_id: hotelId, full_name: guestName })
        .select("id")
        .single();
      guestIds.push(guest!.id);
      const { data: booking } = await admin
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code,
          guest_id: guest!.id,
          check_in: iso(today),
          check_out: plusDays(today, 2),
          status: "confirmed",
          total_cents: 100000,
          adults: 2,
          children: 1,
        })
        .select("id")
        .single();
      bookingIds.push(booking!.id);
      await admin.from("booking_guests").insert([
        {
          hotel_id: hotelId,
          booking_id: booking!.id,
          position: 1,
          full_name: guestName,
        },
        {
          hotel_id: hotelId,
          booking_id: booking!.id,
          position: 2,
          full_name: "Acompañante Uno",
        },
        {
          hotel_id: hotelId,
          booking_id: booking!.id,
          position: 3,
          full_name: "Menor Dos",
        },
      ]);
      return booking!.id;
    }

    try {
      await makeBooking(code1, "QA Recepción Gómez");

      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/reception?code=${code1}`);
      // La reserva aparece en la búsqueda y en Llegadas de hoy: se acota a la primera tarjeta.
      const card = page.locator("li", { hasText: code1 }).first();
      await expect(card.getByText("0 de 3 llegaron")).toBeVisible({
        timeout: 30000,
      });

      // Pestañas: se muestra una lista por vez y la búsqueda queda visible.
      await page
        .getByRole("navigation", { name: "Listas de recepción" })
        .getByRole("link", { name: /Salen hoy/ })
        .click();
      await expect(page).toHaveURL(/tab=salidas/, { timeout: 20000 });
      await page
        .getByRole("navigation", { name: "Listas de recepción" })
        .getByRole("link", { name: /Llegan hoy/ })
        .click();
      await expect(page).toHaveURL(/tab=llegadas/, { timeout: 20000 });
      // Paquete 20, Fase C: pestañas con contador y «Ocupación hoy» (no la del período).
      await expect(
        page
          .getByRole("navigation", { name: "Listas de recepción" })
          .getByRole("link", { name: /^Llegan hoy \d+$/ }),
      ).toHaveAttribute("aria-current", "page");
      await expect(page.getByText("Ocupación hoy", { exact: true })).toBeVisible();
      await expect(card.getByText("0 de 3 llegaron")).toBeVisible({
        timeout: 20000,
      });

      // «Escanear con celular»: la PC muestra el QR de la sesión en un diálogo
      // (el celular solo abre la cámara); «Copiar enlace» comparte la sesión.
      await page.getByRole("button", { name: "Escanear con celular" }).click();
      await expect(
        page.getByAltText("QR para escanear con el celular"),
      ).toBeVisible({ timeout: 20000 });
      await expect(page.getByText("Escaneá con el celular", { exact: true })).toBeVisible();
      const scanDialog = page.getByRole("dialog", { name: "Escanear con celular" });
      await expect(scanDialog.getByRole("button", { name: "Copiar enlace" })).toBeVisible();
      await scanDialog.getByRole("button", { name: "Cancelar" }).click();
      await expect(page.getByAltText("QR para escanear con el celular")).toHaveCount(0);

      // «Llegaron todos»: marca a las 3 personas, emite el código de cargo y
      // el control de llegadas se oculta (queda la etiqueta "todos" en la tarjeta).
      // La búsqueda por código devuelve una sola reserva: su tarjeta ya
      // aparece abierta (etapa 1, ajuste 22/12) y el control está a la vista.
      await card.getByRole("button", { name: /Llegaron todos/ }).click();
      await expect(card.getByText("todos", { exact: true })).toBeVisible({
        timeout: 30000,
      });
      await expect(card.getByText("3 de 3 llegaron")).toHaveCount(0);
      await expect(
        page.getByText("Código para cargos a la habitación"),
      ).toBeVisible();

      // Refresco automático: una reserva creada ahora aparece sin recargar.
      // (Etapa 1: con la fila cerrada el código vive en el detalle; se la
      // encuentra por el nombre del huésped, visible en el encabezado.)
      await makeBooking(code2, "QA Segunda Gómez");
      await expect(page.getByText("QA Segunda Gómez").first()).toBeVisible({
        timeout: 60000,
      });

      // Check-in desde Reservas: también entrega el PIN (tarjeta visible en Recepción).
      const code3 = `QA-REC3-${stamp}`;
      await makeBooking(code3, "QA Tercera Gómez");
      await page.goto(`/dashboard/${hotelId}/bookings`);
      const bookingsCard = page.locator("li", { hasText: code3 }).first();
      await expect(bookingsCard).toBeVisible({ timeout: 30000 });
      await bookingsCard.getByRole("link", { name: "Check-in", exact: true }).click();
      await page.getByRole("button", { name: "Hacer check-in" }).first().click();
      await expect(
        page.getByText("Código para cargos a la habitación"),
      ).toBeVisible({ timeout: 30000 });

      // Recepción móvil: el mismo check-in rápido desde el celular, con escáner integrado.
      const code4 = `QA-RECMOV-${stamp}`;
      await makeBooking(code4, "QA Móvil Gómez");
      await page.goto(`/dashboard/${hotelId}/reception/movil?code=${code4}`);
      await expect(
        page.getByRole("heading", { name: "Llegada" }),
      ).toBeVisible({ timeout: 30000 });
      await expect(page.getByText(/0 de 3 llegaron/i)).toBeVisible();
      await expect(page.getByRole("link", { name: "Escanear otro pase" })).toBeVisible();
      await page.getByRole("button", { name: "Llegaron todos (3)" }).click();
      // Al llegar todos, la reserva pasa a «En casa» y la tarjeta de llegadas
      // se retira (queda el pase leído con su estado y la tarjeta del PIN).
      await expect(page.getByText("Llegaron todos.")).toBeVisible({ timeout: 30000 });
      await expect(page.getByText("Pase leído · EN CASA")).toBeVisible();
      await expect(
        page.getByText("Código para cargos a la habitación"),
      ).toBeVisible();

      // Filtros de Reservas: persisten en la URL al recargar.
      await page.goto(
        `/dashboard/${hotelId}/bookings?status=checked_in&q=${code1}`,
      );
      await expect(page.locator("li", { hasText: code1 }).first()).toBeVisible({
        timeout: 30000,
      });
      await page.reload();
      await expect(page.locator("li", { hasText: code1 }).first()).toBeVisible({
        timeout: 30000,
      });
      // Paquete 20, Fase C: el estado es una pestaña; ?status= abre la que lo contiene.
      await expect(
        page
          .getByRole("navigation", { name: "Estados de reserva" })
          .getByRole("link", { name: /^En hotel/ }),
      ).toHaveAttribute("aria-current", "page");

      // Buscador global (Ctrl+K) desde el panel de escritorio: encuentra la reserva por código.
      await page.goto(`/dashboard/${hotelId}/reception`);
      await page.keyboard.press("Control+k");
      await page.getByRole("textbox", { name: "Buscar en el hotel" }).fill(code1);
      await expect(page.getByText(code1).first()).toBeVisible({ timeout: 20000 });
      await page.keyboard.press("Escape");

      // Novedades: una importante creada aparece como alerta en Recepción y se resuelve ahí.
      const noteBody = `QA-NOVEDADES ${stamp} revisar la caldera`;
      await page.goto(`/dashboard/${hotelId}/novedades`);
      await expect(page.getByRole("heading", { name: "Novedades" })).toBeVisible({
        timeout: 30000,
      });
      await page
        .getByLabel("Qué pasó / qué queda pendiente")
        .fill(noteBody);
      await page.getByLabel("Prioridad").selectOption("important");
      await page.getByRole("button", { name: "Dejar novedad" }).click();
      await expect(page.getByText(noteBody)).toBeVisible({ timeout: 20000 });

      await page.goto(`/dashboard/${hotelId}/reception`);
      await expect(page.getByText(noteBody)).toBeVisible({ timeout: 30000 });
      // El botón de ESTA novedad: puede haber otras importantes en el hotel demo.
      await page
        .getByRole("listitem")
        .filter({ hasText: noteBody })
        .getByRole("button", { name: "Resolver" })
        .click();
      await expect(page.getByText(noteBody)).toHaveCount(0, { timeout: 20000 });

      await page.goto(`/dashboard/${hotelId}/novedades`);
      await expect(page.getByText(noteBody)).toBeVisible({ timeout: 30000 });
      await expect(page.getByText(/Resuelta/).first()).toBeVisible();

      // Filtros por fecha: atrasadas/vencidas/anticipadas no se pierden.
      async function makeRawBooking(
        code: string,
        status: string,
        checkIn: string,
        checkOut: string,
      ) {
        const { data: guest } = await admin
          .from("guests")
          .insert({ hotel_id: hotelId, full_name: `QA Fecha ${code}` })
          .select("id")
          .single();
        guestIds.push(guest!.id);
        const { data: booking } = await admin
          .from("bookings")
          .insert({
            hotel_id: hotelId,
            code,
            guest_id: guest!.id,
            check_in: checkIn,
            check_out: checkOut,
            status,
            total_cents: 100000,
            adults: 1,
            children: 0,
          })
          .select("id")
          .single();
        bookingIds.push(booking!.id);
        await admin.from("booking_guests").insert({
          hotel_id: hotelId,
          booking_id: booking!.id,
          position: 1,
          full_name: `QA Fecha ${code}`,
        });
      }

      const lateCode = `QA-LATE-${stamp}`;
      await makeRawBooking(lateCode, "confirmed", plusDays(today, -1), plusDays(today, 2));
      await page.goto(`/dashboard/${hotelId}/reception?code=${lateCode}`);
      const lateCard = page.locator("li", { hasText: lateCode }).first();
      await expect(lateCard.getByText(/Ingreso atrasado · hace 1 día/)).toBeVisible({
        timeout: 30000,
      });
      await expect(lateCard.getByRole("link", { name: "Ver en Reservas" })).toHaveAttribute(
        "href",
        `/dashboard/${hotelId}/bookings#booking-${lateCode}`,
      );
      await lateCard.getByRole("link", { name: "Check-in", exact: true }).click();
      await expect(page.getByLabel("Seña ($)", { exact: true })).toBeVisible();

      const earlyCode = `QA-EARLY-${stamp}`;
      await makeRawBooking(earlyCode, "checked_in", plusDays(today, 1), plusDays(today, 3));
      await page.goto(`/dashboard/${hotelId}/reception?tab=en-casa&code=${earlyCode}`);
      await expect(
        page.locator("li", { hasText: earlyCode }).first().getByText("Ingreso anticipado"),
      ).toBeVisible({ timeout: 30000 });

      const overdueCode = `QA-OVERDUE-${stamp}`;
      await makeRawBooking(overdueCode, "checked_in", plusDays(today, -3), plusDays(today, -1));
      await page.goto(`/dashboard/${hotelId}/reception?tab=salidas&code=${overdueCode}`);
      await expect(
        page.locator("li", { hasText: overdueCode }).first().getByText(/Salida vencida · hace 1 día/),
      ).toBeVisible({ timeout: 30000 });

      // Check-in con seña por RPC: importe mayor al saldo -> error en línea
      // conservando lo tipeado, sin check-in; importe válido -> check-in y
      // la seña queda registrada como deposit.
      const code5 = `QA-REC5-${stamp}`;
      const booking5 = await makeBooking(code5, "QA Seña Gómez");
      await page.goto(`/dashboard/${hotelId}/reception?code=${code5}`);
      const card5 = page.locator("li", { hasText: code5 }).first();
      await expect(card5).toBeVisible({ timeout: 30000 });
      await card5.getByRole("link", { name: "Check-in", exact: true }).click();
      const depositInput = page.getByLabel("Seña ($)", { exact: true });
      await depositInput.fill("99999");
      await page.getByRole("button", { name: "Hacer check-in" }).click();
      await expect(page.getByText(/supera el saldo/)).toBeVisible({ timeout: 20000 });
      await expect(depositInput).toHaveValue("99999");
      const stillConfirmed = await admin
        .from("bookings")
        .select("status")
        .eq("id", booking5)
        .single();
      expect(stillConfirmed.data!.status).toBe("confirmed");

      await depositInput.fill("400");
      await page.getByRole("button", { name: "Hacer check-in" }).click();
      await expect(page.getByText("Código para cargos a la habitación")).toBeVisible({
        timeout: 30000,
      });
      const pays = await admin
        .from("payments")
        .select("type, amount_cents")
        .eq("booking_id", booking5);
      expect(pays.data).toEqual([{ type: "deposit", amount_cents: 40000 }]);
      const checkedIn = await admin.from("bookings").select("status").eq("id", booking5).single();
      expect(checkedIn.data!.status).toBe("checked_in");

      // Guardar personas por la RPC (0149): en una confirmada el formulario
      // existe, guarda, y la auditoría no lleva datos personales.
      const code6 = `QA-REC6-${stamp}`;
      const booking6 = await makeBooking(code6, "QA Personas Gómez");
      await page.goto(`/dashboard/${hotelId}/reception?code=${code6}`);
      const card6 = page.locator("li", { hasText: code6 }).first();
      await expect(card6).toBeVisible({ timeout: 30000 });
      await card6.getByLabel("Nombre persona 2").fill("Acompañante Editado");
      await card6.getByRole("button", { name: "Guardar personas" }).click();
      await expect(page.getByText(/Personas actualizadas/)).toBeVisible({ timeout: 30000 });
      const { data: edited } = await admin
        .from("booking_guests")
        .select("full_name")
        .eq("booking_id", booking6)
        .eq("position", 2)
        .single();
      expect(edited!.full_name).toBe("Acompañante Editado");
      const { data: audits } = await admin
        .from("audit_log")
        .select("detail")
        .eq("entity_id", booking6)
        .eq("action", "booking_guests_updated")
        .order("created_at", { ascending: false })
        .limit(1);
      expect(audits).toHaveLength(1);
      expect(JSON.stringify(audits![0].detail)).not.toContain("Acompañante Editado");

      // Etapa 2: escribir un nombre sin guardar, marcar una llegada y
      // verificar que lo tipeado no se pierde; después, guardar persiste.
      const code7 = `QA-REC7-${stamp}`;
      const booking7 = await makeBooking(code7, "QA Llegada Gómez");
      await page.goto(`/dashboard/${hotelId}/reception?code=${code7}`);
      const card7 = page.locator("li", { hasText: code7 }).first();
      await expect(card7).toBeVisible({ timeout: 30000 });
      await card7.getByRole("link", { name: "Check-in", exact: true }).click();
      await expect(page.getByRole("heading", { name: /Check-in/ })).toBeVisible({
        timeout: 30000,
      });
      const name2 = page.getByLabel("Nombre persona 2");
      await name2.fill("Acompañante Sin Guardar");
      await page
        .getByRole("button", { name: /Marcar llegada de QA Llegada Gómez/ })
        .click();
      await expect(name2).toHaveValue("Acompañante Sin Guardar");
      await expect(
        page.getByRole("button", { name: /Desmarcar llegada de QA Llegada Gómez/ }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Guardar personas" }).click();
      await expect(page.getByText(/Personas actualizadas/)).toBeVisible({
        timeout: 30000,
      });
      const { data: edited7 } = await admin
        .from("booking_guests")
        .select("full_name")
        .eq("booking_id", booking7)
        .eq("position", 2)
        .single();
      expect(edited7!.full_name).toBe("Acompañante Sin Guardar");

      // Etapa 3: pantalla propia de check-out. La cuenta muestra
      // «Alojamiento · noches», «Consumos» y «Pagado» (total de pagos, no
      // solo la seña); un pago mayor al saldo vuelve en línea sin salir de
      // la pantalla; registrar el saldo deja la cuenta en «Pagado» y el
      // cierre vuelve a la lista con el comprobante guardado.
      const code8 = `QA-REC8-${stamp}`;
      const booking8 = await makeBooking(code8, "QA Cierre Gómez");
      await admin
        .from("bookings")
        .update({ status: "checked_in" })
        .eq("id", booking8);
      await admin.from("payments").insert({
        hotel_id: hotelId,
        booking_id: booking8,
        amount_cents: 40000,
        method: "cash",
        type: "deposit",
      });
      await page.goto(`/dashboard/${hotelId}/reception?code=${code8}`);
      const card8 = page.locator("li", { hasText: code8 }).first();
      await expect(card8).toBeVisible({ timeout: 30000 });
      await card8.getByRole("link", { name: "Check-out", exact: true }).click();
      await expect(page.getByRole("heading", { name: /Check-out/ })).toBeVisible({
        timeout: 30000,
      });
      await expect(page.getByText("Alojamiento · 2 noches")).toBeVisible();
      await expect(page.getByText("Pagado", { exact: true })).toBeVisible();
      await expect(page.getByText(/Queda un saldo de \$ 600/)).toBeVisible();
      const amount8 = page.getByLabel("Importe ($)", { exact: true });
      await amount8.fill("99999");
      await page.getByRole("button", { name: "Registrar pago", exact: true }).click();
      await expect(page.getByText(/en efectivo\?/)).toBeVisible();
      await page.getByRole("button", { name: "Sí, registrar pago" }).click();
      await expect(page.getByText(/supera el saldo/)).toBeVisible({ timeout: 20000 });
      await expect(amount8).toHaveValue("99999");
      await expect(page).toHaveURL(new RegExp(`/reception/checkout/${booking8}`));
      await amount8.fill("600");
      await page.getByRole("button", { name: "Registrar pago", exact: true }).click();
      await page.getByRole("button", { name: "Sí, registrar pago" }).click();
      await expect(page.getByText(/Pago registrado/)).toBeVisible({ timeout: 20000 });
      await expect(page.getByText("Pagado", { exact: true }).last()).toBeVisible();
      await page.locator('input[name="invoiceNumber"]').fill("B 0003-00001999");
      await page.getByRole("button", { name: "Hacer check-out" }).first().click();
      await expect(page.getByText("Check-out registrado")).toBeVisible({
        timeout: 30000,
      });
      const { data: closed8 } = await admin
        .from("bookings")
        .select("status, invoice_number")
        .eq("id", booking8)
        .single();
      expect(closed8!.status).toBe("checked_out");
      expect(closed8!.invoice_number).toBe("B 0003-00001999");

      // Etapa 4: cambio de habitación con tiles buscables. La reserva queda
      // «en casa» con una línea en la habitación de origen y se traslada a
      // una libre elegida por tile; el botón refleja el destino.
      const code9 = `QA-REC9-${stamp}`;
      const booking9 = await makeBooking(code9, "QA Traslado Gómez");
      const { data: activeRooms } = await admin
        .from("rooms")
        .select("id, code")
        .eq("hotel_id", hotelId)
        .eq("status", "active")
        .order("code");
      expect((activeRooms ?? []).length).toBeGreaterThan(1);
      const originRoom = activeRooms![0];
      const { data: busyRooms } = await admin
        .from("booking_rooms")
        .select("room_id")
        .eq("hotel_id", hotelId)
        .in("status", ["pending", "confirmed"])
        .lt("check_in", plusDays(today, 2))
        .gt("check_out", iso(today));
      const takenIds = new Set((busyRooms ?? []).map((b) => b.room_id));
      const targetRoom = (activeRooms ?? []).find(
        (r) => r.id !== originRoom.id && !takenIds.has(r.id),
      );
      expect(targetRoom).toBeTruthy();
      await admin.from("booking_rooms").insert({
        hotel_id: hotelId,
        booking_id: booking9,
        room_id: originRoom.id,
        check_in: iso(today),
        check_out: plusDays(today, 2),
        price_cents: 100000,
        status: "confirmed",
      });
      await admin
        .from("bookings")
        .update({ status: "checked_in" })
        .eq("id", booking9);
      await page.goto(`/dashboard/${hotelId}/reception?tab=en-casa&code=${code9}`);
      const card9 = page.locator("li", { hasText: code9 }).first();
      await expect(card9).toBeVisible({ timeout: 30000 });
      await card9.getByRole("link", { name: "Cambiar hab." }).click();
      await expect(
        page.getByRole("heading", { name: /Cambiar de habitación/ }),
      ).toBeVisible({ timeout: 30000 });
      await page.getByLabel("Buscar habitación").fill(targetRoom!.code);
      await page
        .getByRole("button", { name: new RegExp(`Habitación ${targetRoom!.code}`) })
        .click();
      await expect(
        page.getByRole("button", { name: `Pasar a la ${targetRoom!.code}` }).first(),
      ).toBeVisible();
      await page.locator('textarea[name="reason"]').fill("No anda el aire acondicionado (QA)");
      await page
        .getByRole("button", { name: `Pasar a la ${targetRoom!.code}` })
        .first()
        .click();
      await expect(page.getByText(/trasladada de la/)).toBeVisible({ timeout: 30000 });
      const { data: lines9 } = await admin
        .from("booking_rooms")
        .select("room_id")
        .eq("booking_id", booking9);
      expect((lines9 ?? []).some((l) => l.room_id === targetRoom!.id)).toBe(true);

      // Etapa 4: hoja «Código de consumos» para reemitir (misma acción; el
      // PIN nuevo no se muestra en recepción).
      const { data: hotelRowPin } = await admin
        .from("hotels")
        .select("settings")
        .eq("id", hotelId)
        .single();
      origHotelSettings = (hotelRowPin?.settings ?? {}) as Record<string, unknown>;
      await admin
        .from("hotels")
        .update({ settings: { ...origHotelSettings, pos_charge_requires_pin: true } })
        .eq("id", hotelId);
      await page.goto(`/dashboard/${hotelId}/reception?tab=en-casa&code=${code5}`);
      const cardPin = page.locator("li", { hasText: code5 }).first();
      await expect(cardPin).toBeVisible({ timeout: 30000 });
      await cardPin.getByRole("button", { name: "Abrir código de cargo" }).click();
      await expect(page.getByText("Código de consumos", { exact: true })).toBeVisible();
      await page.locator('input[name="reason"]').fill("Perdió la tarjeta (QA etapa 4)");
      await page.getByRole("button", { name: "Generar código nuevo" }).click();
      await expect(page.getByText(/el huésped lo ve una sola vez en «Mi estadía»/)).toBeVisible({
        timeout: 30000,
      });

      // Etapa 5: búsqueda manual en el celular (sin cámara) desde «Escanear
      // pase»; la lista de llegadas de hoy lleva el nuevo encabezado.
      const code10 = `QA-REC10-${stamp}`;
      await makeBooking(code10, "QA Manual Gómez");
      await page.goto(`/dashboard/${hotelId}/reception/movil`);
      await expect(page.getByRole("heading", { name: "Escanear pase" })).toBeVisible({
        timeout: 30000,
      });
      await expect(page.getByRole("heading", { name: /Llegan hoy \(\d+\)/i })).toBeVisible();
      await page.getByLabel("Código de reserva", { exact: true }).fill(code10);
      await page.getByRole("button", { name: "Buscar", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`code=${code10}`));
      await expect(page.getByRole("heading", { name: "Llegada" })).toBeVisible({
        timeout: 30000,
      });
      await expect(page.getByRole("button", { name: "Llegaron todos (3)" })).toBeVisible();

      // Una `pending` encontrada por búsqueda no muestra el formulario
      // (la RPC 0149 solo admite confirmed/checked_in).
      const pendingCode = `QA-PNDG-${stamp}`;
      const { data: pendingGuest } = await admin
        .from("guests")
        .insert({ hotel_id: hotelId, full_name: "QA Pendiente Gómez" })
        .select("id")
        .single();
      guestIds.push(pendingGuest!.id);
      const { data: pendingBooking } = await admin
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: pendingCode,
          guest_id: pendingGuest!.id,
          check_in: plusDays(today, 1),
          check_out: plusDays(today, 3),
          status: "pending",
          total_cents: 100000,
          adults: 2,
          children: 0,
        })
        .select("id")
        .single();
      bookingIds.push(pendingBooking!.id);
      await page.goto(`/dashboard/${hotelId}/reception?code=${pendingCode}`);
      const pendingCard = page.locator("li", { hasText: pendingCode }).first();
      await expect(pendingCard).toBeVisible({ timeout: 30000 });
      await expect(pendingCard.getByText(/Personas de la reserva/)).toHaveCount(0);
      await expect(pendingCard.getByRole("button", { name: "Guardar personas" })).toHaveCount(0);
    } finally {
      if (origHotelSettings) {
        await admin.from("hotels").update({ settings: origHotelSettings }).eq("id", hotelId);
      }
      await admin
        .from("shift_notes")
        .delete()
        .ilike("body", "QA-NOVEDADES %");
      for (const id of bookingIds) {
        await admin.from("booking_guests").delete().eq("booking_id", id);
        await admin.from("booking_rooms").delete().eq("booking_id", id);
        await admin.from("bookings").delete().eq("id", id);
      }
      for (const id of guestIds) {
        await admin.from("guests").delete().eq("id", id);
      }
    }
  });
});
