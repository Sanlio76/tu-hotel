import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

async function demoHotelId(): Promise<string> {
  const { data } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
  return data!.id as string;
}

/** Paquete 20, Fase A: una sola pantalla «Alojamiento y tarifas» con cuatro pestañas. */
test.describe("Alojamiento y tarifas (Paquete 20)", () => {
  test("las cuatro pestañas abren desde el menú y por URL, y la activa sobrevive a recargar", async ({ page }) => {
    test.setTimeout(90_000);
    const hotelId = await demoHotelId();
    await login(page, DEMO.owner.email, DEMO.owner.password);

    // Desde el menú lateral: un solo ítem reemplaza a Habitaciones y Tarifas.
    await page.goto(`/dashboard/${hotelId}/calendar`);
    const menuItem = page.getByRole("link", { name: "Alojamiento y tarifas" }).first();
    await expect(menuItem).toBeAttached();
    await expect(page.getByRole("link", { name: "Tarifas", exact: true })).toHaveCount(0);
    await page.goto(await menuItem.getAttribute("href").then((href) => href!));

    await expect(page.getByRole("heading", { name: "Alojamiento y tarifas", level: 1 })).toBeVisible();
    await expect(page.getByText("Las reservas ya hechas conservan su precio.").first()).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Alojamiento y tarifas" });
    await expect(tabs.getByRole("link", { name: /^Habitaciones \d+$/ })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "+ Nueva habitación" })).toBeVisible();

    const cases: Array<[string, RegExp, string]> = [
      ["tipos", /^Tipos \d+$/, "+ Nuevo tipo"],
      ["tarifas", /^Tarifas \d+$/, "+ Nueva tarifa"],
      ["promos", /^Promos \d+$/, "+ Nueva promo"],
      ["habitaciones", /^Habitaciones \d+$/, "+ Nueva habitación"],
    ];
    for (const [id, label, action] of cases) {
      await tabs.getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(new RegExp(`tab=${id}`));
      await expect(page.getByRole("link", { name: action })).toBeVisible();
      await page.reload();
      await expect(tabs.getByRole("link", { name: label })).toHaveAttribute("aria-current", "page");
    }

    // Las rutas viejas redirigen a la pestaña correcta (sin 404) y conservan el aviso.
    await page.goto(`/dashboard/${hotelId}/rates?ok=${encodeURIComponent("Aviso de prueba")}`);
    await expect(page).toHaveURL(/\/rooms\?tab=tarifas&ok=/);
    await expect(page.getByText("Aviso de prueba")).toBeVisible();
    await page.goto(`/dashboard/${hotelId}/rates/promos`);
    await expect(page).toHaveURL(/\/rooms\?tab=promos/);
    await expect(tabs.getByRole("link", { name: /^Promos \d+$/ })).toHaveAttribute("aria-current", "page");
  });

  test.describe("habitación nueva", () => {
    let createdRoomId: string | null = null;

    test.afterEach(async () => {
      // Habitación de prueba sin reservas ni historial: se borra para no dejar datos en el hotel demo.
      if (createdRoomId) await admin.from("rooms").delete().eq("id", createdRoomId);
      createdRoomId = null;
    });

    test("se crea, se edita con un solo Guardar y se da de baja con confirmación", async ({ page }) => {
      test.setTimeout(90_000);
      const hotelId = await demoHotelId();
      const code = `QA${String(Date.now()).slice(-6)}`;
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);

      await page.getByRole("link", { name: "+ Nueva habitación" }).click();
      const createPanel = page.getByRole("dialog", { name: "Nueva habitación" });
      await createPanel.getByLabel("Código o nombre").fill(code);
      await createPanel.getByLabel("Piso (opcional)").fill("9");
      await createPanel.getByRole("button", { name: "Crear habitación" }).click();
      await expect(page.getByText("Habitación creada")).toBeVisible();
      const { data: created } = await admin
        .from("rooms")
        .select("id, status")
        .eq("hotel_id", hotelId)
        .eq("code", code)
        .single();
      createdRoomId = created!.id;
      expect(created!.status).toBe("active");

      const link = page.getByRole("link", { name: `Habitación ${code}`, exact: true });
      await link.click();
      const panel = page.getByRole("dialog", { name: `Habitación ${code}` });
      await panel.getByLabel("Piso (opcional)").fill("8");
      await panel.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(page.getByText("Habitación actualizada")).toBeVisible();
      await expect(page.getByRole("row").filter({ has: link })).toContainText("8");

      // Dar de baja: pide confirmación antes de enviar.
      await link.click();
      await panel.getByRole("button", { name: "Dar de baja esta habitación" }).click();
      await expect(panel.getByText(`¿Dar de baja la habitación ${code}?`)).toBeVisible();
      await panel.getByRole("button", { name: "Sí, dar de baja" }).click();
      await expect(page.getByText("Estado actualizado")).toBeVisible();
      await expect(page.getByRole("row").filter({ has: link })).toContainText("Dada de baja");
      const { data: after } = await admin.from("rooms").select("status").eq("id", createdRoomId).single();
      expect(after!.status).toBe("inactive");
    });
  });

  test.describe("caso del Paquete 20", () => {
    let restore: (() => Promise<void>) | null = null;
    let createdSiblingId: string | null = null;

    test.afterEach(async () => {
      // Restaura siempre la tarifa del tipo, el tipo y la habitación 102 del hotel demo.
      if (restore) await restore();
      restore = null;
      if (createdSiblingId) await admin.from("rooms").delete().eq("id", createdSiblingId);
      createdSiblingId = null;
    });

    test("Doble $100.000 / $130.000 y la 102 con precio propio; las reservas hechas conservan su precio", async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const hotelId = await demoHotelId();
      const { data: cat } = await admin
        .from("room_categories")
        .select("id, name, rate_id, base_price_cents, extra_guest_cents")
        .eq("hotel_id", hotelId)
        .eq("name", "Habitación Doble")
        .single();
      const { data: rate } = await admin
        .from("rates")
        .select("id, name, night_cents, extra_guest_cents, weekend_night_cents, weekend_extra_guest_cents")
        .eq("id", cat!.rate_id)
        .single();
      const { data: room } = await admin
        .from("rooms")
        .select("id, code, base_price_cents, extra_guest_cents, rate_id")
        .eq("hotel_id", hotelId)
        .eq("code", "102")
        .single();
      let { data: sibling } = await admin
        .from("rooms")
        .select("code")
        .eq("hotel_id", hotelId)
        .eq("category_id", cat!.id)
        .eq("status", "active")
        .is("base_price_cents", null)
        .is("rate_id", null)
        .neq("code", "102")
        .limit(1)
        .single();
      if (!sibling) {
        const code = `QA${String(Date.now()).slice(-6)}`;
        const { data: created, error } = await admin
          .from("rooms")
          .insert({ hotel_id: hotelId, category_id: cat!.id, code, sort_order: 999 })
          .select("id, code")
          .single();
        expect(error).toBeNull();
        expect(created).toBeTruthy();
        createdSiblingId = created!.id;
        sibling = { code: created!.code };
      }
      restore = async () => {
        await admin
          .from("rates")
          .update({
            night_cents: rate!.night_cents,
            extra_guest_cents: rate!.extra_guest_cents,
            weekend_night_cents: rate!.weekend_night_cents,
            weekend_extra_guest_cents: rate!.weekend_extra_guest_cents,
          })
          .eq("id", rate!.id);
        await admin
          .from("room_categories")
          .update({ base_price_cents: cat!.base_price_cents, extra_guest_cents: cat!.extra_guest_cents })
          .eq("id", cat!.id);
        await admin
          .from("rooms")
          .update({
            base_price_cents: room!.base_price_cents,
            extra_guest_cents: room!.extra_guest_cents,
            rate_id: room!.rate_id,
          })
          .eq("id", room!.id);
      };

      // Reservas ya hechas en el hotel: su precio guardado no debe cambiar.
      const { data: before } = await admin
        .from("booking_rooms")
        .select("id, price_cents")
        .eq("hotel_id", hotelId)
        .order("id")
        .limit(50);

      await login(page, DEMO.owner.email, DEMO.owner.password);

      // 1. La tarifa del tipo Doble: $100.000 entre semana y $130.000 el fin de semana.
      await page.goto(`/dashboard/${hotelId}/rooms?tab=tarifas`);
      await page.getByRole("link", { name: rate!.name, exact: true }).click();
      const ratePanel = page.getByRole("dialog", { name: rate!.name });
      await ratePanel.getByLabel("Entre semana, por noche ($)").fill("100000");
      await ratePanel.getByLabel("Fin de semana, por noche ($)").fill("130000");
      await ratePanel.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(page.getByText(`Tarifa «${rate!.name}» actualizada`)).toBeVisible();
      const rateRow = page.getByRole("row").filter({
        has: page.getByRole("link", { name: rate!.name, exact: true }),
      });
      await expect(rateRow).toContainText(/\$\s?100\.000/);
      await expect(rateRow).toContainText(/\$\s?130\.000/);
      await expect(rateRow).toContainText("Tipo Habitación Doble");

      // 2. La 102 con un precio propio.
      await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);
      const link102 = page.getByRole("link", { name: "Habitación 102", exact: true });
      await link102.click();
      const panel = page.getByRole("dialog", { name: "Habitación 102" });
      await panel.getByRole("radio", { name: /Un precio propio/ }).check();
      await panel.getByLabel("Precio por noche ($)").fill("90000");
      await panel.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(page.getByText("Habitación actualizada")).toBeVisible();

      // 3. «Hoy cobra…» sigue la regla: habitación propia → tarifa de la habitación → tarifa del tipo.
      const row102 = page.getByRole("row").filter({ has: link102 });
      await expect(row102).toContainText(/\$\s?90\.000/);
      await expect(row102).toContainText("precio propio");
      await link102.click();
      await expect(panel.getByRole("radio", { name: /Un precio propio/ })).toBeChecked();
      await expect(panel.getByTestId("room-charge")).toContainText(/Hoy cobra \$\s?90\.000 por noche/);
      await expect(panel.getByTestId("room-charge")).toContainText("precio propio");

      const siblingLink = page.getByRole("link", { name: `Habitación ${sibling!.code}`, exact: true });
      await page.goto(`/dashboard/${hotelId}/rooms?tab=habitaciones`);
      await expect(page.getByRole("row").filter({ has: siblingLink })).toContainText(/\$\s?100\.000\s?del tipo/);
      await siblingLink.click();
      await expect(
        page.getByRole("dialog", { name: `Habitación ${sibling!.code}` }).getByTestId("room-charge"),
      ).toContainText(/Hoy cobra \$\s?1[03]0\.000 por noche/);

      const { data: saved } = await admin.from("rooms").select("base_price_cents").eq("id", room!.id).single();
      expect(saved!.base_price_cents).toBe(9_000_000);

      // 4. Las reservas ya hechas conservan su precio.
      const { data: after } = await admin
        .from("booking_rooms")
        .select("id, price_cents")
        .in("id", (before ?? []).map((b) => b.id))
        .order("id");
      expect(after).toEqual(before);
    });
  });
});
