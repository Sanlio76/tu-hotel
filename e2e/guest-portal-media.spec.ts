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

// PNG 1×1 válido (firma + IHDR mínimo que la validación por magic bytes acepta).
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);
const PDF_FICTICIO = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");

function isoPlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe("Editor del portal: bloques Foto y PDF (Paquete 26, M3)", () => {
  test("subir imagen y PDF a {hotelId}/portal, verlos en Mi estadía (titular y acompañante), 403 entre hoteles y baja lógica al quitar el bloque", async ({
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
    const { data: otroHotel } = await db
      .from("hotels")
      .select("id")
      .neq("id", hotelId)
      .limit(1)
      .maybeSingle();
    const otroHotelId = (otroHotel?.id as string | undefined) ?? "00000000-0000-0000-0000-000000000000";

    let bookingId: string | null = null;
    let guestId: string | null = null;
    const storagePaths = new Set<string>();

    try {
      const restSettings = { ...origSettings };
      delete restSettings.guest_portal_layout;
      await db
        .from("hotels")
        .update({ settings: { ...restSettings, guest_companions_max: 6 } })
        .eq("id", hotelId);

      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Media Titular",
          email: `qa-media-${Date.now()}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-MEDIA-${Date.now()}`,
          guest_id: guestId,
          check_in: isoPlus(0),
          check_out: isoPlus(2),
          adults: 2,
          children: 0,
          status: "checked_in",
          pay_at_hotel: true,
          total_cents: 100000,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;
      const titularToken = booking!.checkin_token as string;
      const stay = `/h/${slug}/mi-estadia/${titularToken}`;

      await mkdir(CAPTURAS, { recursive: true });

      await page.setViewportSize({ width: 1440, height: 900 });
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(`/dashboard/${hotelId}/portal`);
      const editor = page.getByTestId("guest-portal-editor");
      await expect(editor).toBeVisible({ timeout: 30_000 });
      const panel = page.getByTestId("portal-block-editor");

      // --- Foto: agregar bloque y subir la imagen ficticia.
      await editor.getByRole("button", { name: /Agregar bloque/ }).click();
      await editor.getByRole("button", { name: /Foto$/ }).click();
      await panel.locator('input[type="file"]').setInputFiles({
        name: "fachada-qa.png",
        mimeType: "image/png",
        buffer: PNG_1PX,
      });
      await expect(page.getByTestId("portal-foto-thumb")).toBeVisible({ timeout: 30_000 });
      const fotoUrlValue = await panel.getByLabel("Dirección de la foto (https://…)").inputValue();
      expect(fotoUrlValue).toContain(`/${hotelId}/portal/`);
      expect(fotoUrlValue).toContain("fachada-qa.png");
      storagePaths.add(decodeURIComponent(fotoUrlValue.split("/website/")[1] ?? ""));
      await panel.getByLabel("Texto alternativo (español)").fill("Fachada QA M3");
      await panel.getByLabel("Título (español)", { exact: true }).fill("Nuestra fachada");

      // --- PDF: agregar bloque y subir el PDF ficticio.
      await editor.getByRole("button", { name: /Agregar bloque/ }).click();
      await editor.getByRole("button", { name: /PDF$/ }).click();
      await panel.locator('input[type="file"]').setInputFiles({
        name: "Reglas QA.pdf",
        mimeType: "application/pdf",
        buffer: PDF_FICTICIO,
      });
      await expect(panel).toContainText("Reglas QA.pdf", { timeout: 30_000 });
      await expect(panel).toContainText(`${PDF_FICTICIO.length} B`);
      const pdfUrlValue = await panel.getByLabel("Dirección del PDF (https://…)").inputValue();
      expect(pdfUrlValue).toContain(`/${hotelId}/portal/`);
      storagePaths.add(decodeURIComponent(pdfUrlValue.split("/website/")[1] ?? ""));
      await panel.getByLabel("Texto del botón (español)", { exact: true }).fill("Reglas QA (PDF)");

      // --- 403 entre hoteles: subir a otro hotel con la sesión del demo.
      const cross = await page.evaluate(
        async ({ otroId, bytes }) => {
          const fd = new FormData();
          fd.set("file", new File([new Uint8Array(bytes)], "fachada-qa.png", { type: "image/png" }));
          fd.set("bucket", "website");
          fd.set("kind", "image");
          fd.set("hotelId", otroId);
          fd.set("subdir", "portal");
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          return { status: res.status };
        },
        { otroId: otroHotelId, bytes: Array.from(PNG_1PX) },
      );
      expect(cross.status).toBe(otroHotel ? 403 : 403);

      // --- Guardar el diseño.
      await page.getByRole("button", { name: "Guardar diseño del portal" }).click();
      await expect(page.getByText("Diseño del portal guardado")).toBeVisible({ timeout: 30_000 });

      // --- Titular: foto y PDF visibles en Mi estadía (390 y 1440).
      await page.goto(stay);
      await page.setViewportSize({ width: 390, height: 844 });
      const fotoImg = page.getByRole("img", { name: "Fachada QA M3" });
      await expect(fotoImg).toBeVisible();
      expect(await fotoImg.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      const pdfLink = page.getByRole("link", { name: /Reglas QA \(PDF\)/ });
      await expect(pdfLink).toBeVisible();
      // La metadata (nombre y tamaño) va debajo del enlace, no adentro (8.308).
      await expect(page.getByText("Reglas QA.pdf")).toBeVisible();
      await expect(page.getByText(new RegExp(`${PDF_FICTICIO.length} B`))).toBeVisible();
      expect(await pdfLink.getAttribute("href")).toContain(`/${hotelId}/portal/`);
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-media-mi-estadia-390.png` });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(page.getByRole("img", { name: "Fachada QA M3" })).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_portal-media-mi-estadia-1440.png` });

      // --- Acompañante: también ve foto y PDF (sin PIN).
      const creada = await anon().rpc("create_portal_companion", {
        p_titular_token: titularToken,
        p_label: "Grupo QA",
      });
      expect(creada.error).toBeNull();
      const companionToken = (creada.data as { token: string }).token;
      await page.goto(`/h/${slug}/mi-estadia/${companionToken}`);
      await expect(page.getByTestId("companion-banner")).toBeVisible();
      await expect(page.getByRole("img", { name: "Fachada QA M3" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Reglas QA \(PDF\)/ })).toBeVisible();
      await expect(page.getByTestId("stay-pin")).toHaveCount(0);

      // --- Baja lógica: quitar el bloque foto no borra el archivo.
      const fotoPath = [...storagePaths].find((p) => p.includes("fachada-qa"))!;
      await page.goto(`/dashboard/${hotelId}/portal`);
      const fotoRow = page.locator('[data-block-type="foto"]');
      await fotoRow.getByRole("button", { name: /Borrar bloque/ }).click();
      await fotoRow.getByRole("button", { name: "Sí, borrar" }).click();
      await page.getByRole("button", { name: "Guardar diseño del portal" }).click();
      await expect(page.getByText("Diseño del portal guardado")).toBeVisible({ timeout: 30_000 });
      await page.goto(stay);
      await expect(page.getByRole("img", { name: "Fachada QA M3" })).toHaveCount(0);
      const stillThere = await db.storage.from("website").download(fotoPath);
      expect(stillThere.error).toBeNull();
      expect(stillThere.data).toBeTruthy();
    } finally {
      if (storagePaths.size > 0) {
        await db.storage.from("website").remove([...storagePaths]);
      }
      if (bookingId) {
        await db.from("guest_portal_companions").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
