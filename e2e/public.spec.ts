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

async function setLegalData(
  admin: ReturnType<typeof serviceClient>,
  hotelId: string,
  legal: Record<string, string> | null,
) {
  const { data: hotel } = await admin
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const settings = { ...((hotel?.settings ?? {}) as Record<string, unknown>) };
  if (legal) Object.assign(settings, legal);
  else {
    delete settings.legal_name;
    delete settings.legal_cuit;
    delete settings.legal_address;
    delete settings.legal_email;
  }
  await admin.from("hotels").update({ settings }).eq("id", hotelId);
  return (hotel?.settings ?? {}) as Record<string, unknown>;
}

test.describe("sitio público", () => {
  test("renderiza el hotel por slug", async ({ page }) => {
    await page.goto("/h/demo-giraldilla");

    // No depende del diseño publicado (lo cambian el editor y sus E2E): se
    // verifica el hotel, que el lienzo tenga contenido y el widget de reserva.
    await expect(page.getByRole("link", { name: "Hotel Demo Giraldilla" }).first()).toBeVisible();
    await expect(page.locator("main img").filter({ visible: true }).first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Enviar solicitud" }).filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test("un hotel no publicado no es accesible", async ({ page }) => {    await page.goto("/h/demo-otro-hotel");
    // El hotel no publicado no se lee (RLS): no muestra su contenido.
    // En producción `notFound()` devuelve 200 por streaming, así que se
    // verifica el contenido, no el código de estado.
    await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
    await expect(page.getByText("Hotel Demo Otro")).toHaveCount(0);
  });

  test("solicitud de reserva web crea una pendiente", async ({ page }) => {
    await page.goto("/h/demo-giraldilla");

    // Fecha lejana al azar por corrida (antes era fija y saturaba la categoría, C3).
    const email = `qa-e2e-${Date.now()}@demo.local`;
    const start = new Date(Date.UTC(2040 + Math.floor(Math.random() * 20), Math.floor(Math.random() * 12), 1 + Math.floor(Math.random() * 25)));
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const checkIn = iso(start);
    const checkOut = iso(new Date(start.getTime() + 2 * 86_400_000));

    try {
      await page.fill('input[name="guestName"]', "QA E2E");
      await page.fill('input[name="guestEmail"]', email);
      await page.selectOption('select[name="categoryId"]', { label: "Habitación Doble" });
      await page.fill('input[name="checkIn"]', checkIn);
      await page.fill('input[name="checkOut"]', checkOut);
      await page.getByRole("button", { name: "Enviar solicitud" }).click();

      await expect(page.getByText("Solicitud recibida")).toBeVisible();
    } finally {
      // Limpieza propia: reserva, líneas, aviso y ficha de la solicitud de prueba.
      const admin = serviceClient();
      const { data: guests } = await admin.from("guests").select("id").eq("email", email);
      const guestIds = (guests ?? []).map((g) => g.id as string);
      if (guestIds.length > 0) {
        const { data: bookings } = await admin
          .from("bookings")
          .select("id, code, hotel_id")
          .in("guest_id", guestIds);
        for (const b of bookings ?? []) {
          await admin
            .from("notifications")
            .delete()
            .eq("hotel_id", b.hotel_id)
            .eq("type", "web_booking")
            .ilike("body", `%${b.code}%`);
          await admin.from("booking_rooms").delete().eq("booking_id", b.id);
          await admin.from("bookings").delete().eq("id", b.id);
        }
        await admin.from("guests").delete().in("id", guestIds);
      }
    }
  });

  test("entrar con #site-booking scrollea al widget (escritorio)", async ({ page }) => {
    await page.goto("/h/demo-giraldilla#site-booking");
    await expect(page.locator("#site-booking-desktop")).toBeInViewport();
  });
});

test.describe("sitio público en celular", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("sin scroll horizontal y con la reserva visible", async ({ page }) => {
    await page.goto("/h/demo-giraldilla");

    await expect(page.getByRole("link", { name: "Hotel Demo Giraldilla" }).first()).toBeVisible();

    const sinScrollHorizontal = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(sinScrollHorizontal).toBe(true);

    // El widget de reserva queda en el flujo apilado y es usable.
    await expect(
      page.getByRole("button", { name: "Enviar solicitud" }),
    ).toBeVisible();
  });

  test("entrar con #site-booking scrollea al widget (celular)", async ({ page }) => {
    await page.goto("/h/demo-giraldilla#site-booking");
    await expect(page.locator("#site-booking-mobile")).toBeInViewport();
  });
});

test.describe("política de privacidad del hotel", () => {
  test("sin datos legales la ruta da 404 y no hay link en el pie", async ({ page }) => {
    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const original = await setLegalData(admin, hotel!.id, null);
    try {
      await page.goto("/h/demo-giraldilla");
      await expect(
        page.getByRole("link", { name: "Política de privacidad" }),
      ).toHaveCount(0);
      await page.goto("/h/demo-giraldilla/privacidad");
      await expect(
        page.getByRole("heading", { name: "Página no encontrada" }),
      ).toBeVisible();
    } finally {
      await admin
        .from("hotels")
        .update({ settings: original })
        .eq("id", hotel!.id);
    }
  });

  test("con datos legales la página existe y el link aparece", async ({ page }) => {
    const admin = serviceClient();
    const { data: hotel } = await admin
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const { data: before } = await admin
      .from("hotels")
      .select("settings")
      .eq("id", hotel!.id)
      .single();
    const original = (before?.settings ?? {}) as Record<string, unknown>;
    try {
      await setLegalData(admin, hotel!.id, {
        legal_name: "Hotel Demo SRL",
        legal_cuit: "30-12345678-9",
        legal_address: "Calle Falsa 123, Chascomús",
        legal_email: "privacidad@demo.local",
      });

      await page.goto("/h/demo-giraldilla/privacidad");
      await expect(
        page.getByRole("heading", { name: "Política de privacidad" }),
      ).toBeVisible();
      await expect(page.getByText("Hotel Demo SRL").first()).toBeVisible();

      await page.goto("/h/demo-giraldilla");
      await expect(
        page.getByRole("link", { name: "Política de privacidad" }).first(),
      ).toBeVisible();
    } finally {
      await admin
        .from("hotels")
        .update({ settings: original })
        .eq("id", hotel!.id);
    }
  });
});
