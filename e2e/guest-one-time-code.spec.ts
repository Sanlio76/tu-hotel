import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
const anon = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });

const CAPTURAS = "D:/Desktop/IMAGENES";

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

test.describe("Mi estadía: código de un solo uso para autorizar un pedido (Paquete 26, M7)", () => {
  test("el titular genera el código, recepción lo usa una sola vez, el segundo uso y el vencido fallan", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, slug, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const origSettings = (hotel!.settings ?? {}) as Record<string, unknown>;
    const { data: room } = await db
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();

    let bookingId: string | null = null;
    let guestId: string | null = null;
    const code = `QA-OTC-${Date.now()}`;
    try {
      await db
        .from("hotels")
        .update({
          settings: {
            ...origSettings,
            pos_charge_requires_pin: true,
            pos_charge_requires_adult: false,
            one_time_charge_codes_enabled: true,
            one_time_charge_code_ttl_minutes: 120,
            one_time_charge_code_max_cents: 5000,
          },
        })
        .eq("id", hotelId);

      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Código Titular",
          email: `qa-once-${Date.now()}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const today = new Date();
      const out = new Date(today);
      out.setDate(out.getDate() + 2);
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code,
          guest_id: guestId,
          check_in: iso(today),
          check_out: iso(out),
          status: "checked_in",
          total_cents: 100000,
          adults: 2,
          children: 0,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;
      const titularToken = booking!.checkin_token as string;
      await db.from("booking_rooms").insert({
        booking_id: bookingId,
        hotel_id: hotelId,
        room_id: room!.id,
        check_in: iso(today),
        check_out: iso(out),
        price_cents: 100000,
        status: "confirmed",
      });
      // PIN real del titular (hash como lo guarda issue_charge_pin).
      const pinHash = createHash("sha256").update(`${bookingId}:123456`).digest("hex");
      await db.from("bookings").update({ charge_pin_hash: pinHash }).eq("id", bookingId);

      await mkdir(CAPTURAS, { recursive: true });
      const stay = `/h/${slug}/mi-estadia/${titularToken}`;

      // El titular genera el código en Mi estadía: se muestra una sola vez.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(stay);
      const share = page.getByTestId("one-time-share");
      await expect(share).toBeVisible({ timeout: 30_000 });
      await expect(share).toContainText("120 minutos");
      await share.getByRole("button", { name: "Generar código" }).click();
      const codeValue = page.getByTestId("one-time-code-value");
      await expect(codeValue).toBeVisible({ timeout: 20_000 });
      const codigo1 = (await codeValue.innerText()).trim();
      expect(codigo1).toMatch(/^\d{4}$/);
      await page.getByRole("button", { name: "Ya lo anoté" }).click();
      await expect(codeValue).toHaveCount(0);
      await page.screenshot({ path: `${CAPTURAS}/qa_one-time-code-mi-estadia-390.png` });

      // Recepción usa el código como si fuera el PIN (un solo cargo).
      await page.setViewportSize({ width: 1440, height: 900 });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      const cargarConCodigo = async (desc: string, monto: string, pin: string) => {
        await page.goto(`/dashboard/${hotelId}/reception?tab=en-casa&code=${code}`);
        const card = page
          .locator("li", { hasText: code })
          .filter({ has: page.locator('input[name="description"]') })
          .first();
        await card.locator("summary", { hasText: "Cuenta" }).click();
        await card.locator('input[name="description"]').fill(desc);
        await card.locator('input[name="amountPesos"]').fill(monto);
        await card.getByLabel("Quién lo pidió").selectOption("acompanante");
        await card.getByLabel("Por qué canal").selectOption("mostrador");
        await card.locator('input[name="chargePin"]').fill(pin);
        await card.getByRole("button", { name: "Cargar consumo" }).click();
      };

      await cargarConCodigo("Pedido QA uno", "30", codigo1);
      await expect(page.getByText(/Cargo registrado/)).toBeVisible({ timeout: 30_000 });
      const cardOk = page
        .locator("li", { hasText: code })
        .filter({ has: page.locator('input[name="description"]') })
        .first();
      await cardOk.locator("summary", { hasText: "Cuenta" }).click();
      await expect(cardOk).toContainText("Autorizado por QA Código Titular");

      // Segundo uso del mismo código: falla.
      await cargarConCodigo("Pedido QA dos", "10", codigo1);
      await expect(page.getByText(/no coincide con la habitación/)).toBeVisible({ timeout: 30_000 });

      // El código vencido tampoco pasa.
      await page.goto(stay);
      await expect(share).toBeVisible();
      await share.getByRole("button", { name: "Generar código" }).click();
      const codigo2 = (await codeValue.innerText()).trim();
      expect(codigo2).toMatch(/^\d{4}$/);
      await page.getByRole("button", { name: "Ya lo anoté" }).click();
      await db
        .from("room_charge_one_time_codes")
        .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
        .eq("booking_id", bookingId);
      await cargarConCodigo("Pedido QA vencido", "10", codigo2);
      await expect(page.getByText(/no coincide con la habitación/)).toBeVisible({ timeout: 30_000 });

      // El acompañante no ve la sección ni el PIN.
      const creada = await anon().rpc("create_portal_companion", {
        p_titular_token: titularToken,
        p_label: "Grupo QA",
      });
      expect(creada.error).toBeNull();
      const companionToken = (creada.data as { token: string }).token;
      await page.goto(`/h/${slug}/mi-estadia/${companionToken}`);
      await expect(page.getByTestId("companion-banner")).toBeVisible();
      await expect(page.getByTestId("one-time-share")).toHaveCount(0);
      await expect(page.getByTestId("stay-pin")).toHaveCount(0);
    } finally {
      if (bookingId) {
        await db.from("guest_portal_companions").delete().eq("booking_id", bookingId);
        await db.from("booking_charges").delete().eq("booking_id", bookingId);
        await db.from("booking_rooms").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
