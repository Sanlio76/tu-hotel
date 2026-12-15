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

const CAPTURAS = "D:/Desktop/IMAGENES";
const PDF_REAL = Buffer.from("%PDF-1.4\n% QA reglas del hotel\n");

function isoPlus(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe("PDF de reglas del hotel (Paquete 24, Paso 1b)", () => {
  test("se sube seguro, se descarga desde Mi estadía y un hotel no puede usar el de otro", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id, slug, settings")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const slug = hotel!.slug as string;
    const origSettings = (hotel!.settings ?? {}) as Record<string, unknown>;

    let otherHotelId: string | null = null;
    let bookingId: string | null = null;
    let guestId: string | null = null;
    let uploadedPath: string | null = null;
    try {
      const { data: otro } = await db
        .from("hotels")
        .insert({ slug: `qa-pdf-otro-${Date.now()}`, name: "QA Otro Hotel" })
        .select("id")
        .single();
      otherHotelId = otro!.id as string;

      await login(page, DEMO.owner.email, DEMO.owner.password);

      async function subirPdf(buffer: Buffer, hotelDestino: string, nombre = "reglas.pdf") {
        return page.request.post("/api/upload", {
          multipart: {
            file: { name: nombre, mimeType: "application/pdf", buffer },
            bucket: "website",
            kind: "pdf",
            hotelId: hotelDestino,
          },
        });
      }

      // No es un PDF real, aunque se llame .pdf y diga application/pdf.
      const falso = await subirPdf(Buffer.from("esto no es un pdf"), hotelId);
      expect(falso.status()).toBe(400);
      expect((await falso.json()).error).toContain("no es un PDF");

      // Más de 10 MB.
      const grande = Buffer.alloc(10 * 1024 * 1024 + 1);
      Buffer.from("%PDF-").copy(grande, 0);
      const excedido = await subirPdf(grande, hotelId);
      expect(excedido.status()).toBe(400);
      expect((await excedido.json()).error).toContain("10 MB");

      // Otro hotel: la dueña demo no tiene settings.manage ajeno.
      const ajeno = await subirPdf(PDF_REAL, otherHotelId);
      expect(ajeno.status()).toBe(403);

      // PDF real al hotel demo.
      const okRes = await subirPdf(PDF_REAL, hotelId, "QA Reglas.pdf");
      expect(okRes.status()).toBe(200);
      const okJson = (await okRes.json()) as { url: string; path: string };
      uploadedPath = okJson.path;
      expect(okJson.path.startsWith(`${hotelId}/reglas/`)).toBe(true);

      // Reserva QA para abrir el portal.
      const { data: guest } = await db
        .from("guests")
        .insert({
          hotel_id: hotelId,
          full_name: "QA Portal PDF",
          email: `qa-pdf-${Date.now()}@demo.local`,
        })
        .select("id")
        .single();
      guestId = guest!.id as string;
      const { data: booking } = await db
        .from("bookings")
        .insert({
          hotel_id: hotelId,
          code: `QA-PDF-${Date.now()}`,
          guest_id: guestId,
          check_in: isoPlus(0),
          check_out: isoPlus(2),
          adults: 2,
          children: 0,
          status: "checked_in",
          total_cents: 50000,
        })
        .select("id, checkin_token")
        .single();
      bookingId = booking!.id as string;

      await db
        .from("hotels")
        .update({
          settings: {
            ...origSettings,
            guest_rules_pdf_es: {
              url: okJson.url,
              path: okJson.path,
              name: "QA Reglas.pdf",
              size: PDF_REAL.length,
              updated_at: new Date().toISOString(),
            },
          },
        })
        .eq("id", hotelId);

      const stay = `/h/${slug}/mi-estadia/${booking!.checkin_token}`;
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(stay);
      const boton = page.getByRole("link", { name: /Descargar reglas del hotel \(PDF\)/ });
      await expect(boton).toBeVisible();
      await expect(page.getByText(/QA Reglas\.pdf/)).toBeVisible();
      await mkdir(CAPTURAS, { recursive: true });
      await page.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-pdf-390.png` });

      // El botón descarga el PDF correcto.
      const descarga = await page.request.get(okJson.url);
      expect(descarga.ok()).toBe(true);
      expect((await descarga.body()).subarray(0, 5).toString()).toBe("%PDF-");

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload();
      await expect(boton).toBeVisible();
      await page.screenshot({ path: `${CAPTURAS}/qa_mi-estadia-pdf-1440.png` });

      // Configuración muestra el PDF cargado.
      await page.goto(`/dashboard/${hotelId}/settings?tab=checkin`);
      await expect(page.getByRole("heading", { name: "Reglas del hotel (PDF)" })).toBeVisible();
      await expect(page.getByText(/QA Reglas\.pdf/).first()).toBeVisible();

      // Sin PDF, el botón no se muestra.
      const limpio = { ...origSettings };
      delete limpio.guest_rules_pdf_es;
      delete limpio.guest_rules_pdf_en;
      await db.from("hotels").update({ settings: limpio }).eq("id", hotelId);
      await page.goto(stay);
      await expect(page.getByRole("link", { name: /Descargar reglas del hotel/ })).toHaveCount(0);
    } finally {
      if (bookingId) {
        await db.from("booking_charges").delete().eq("booking_id", bookingId);
        await db.from("booking_rooms").delete().eq("booking_id", bookingId);
        await db.from("bookings").delete().eq("id", bookingId);
      }
      if (guestId) await db.from("guests").delete().eq("id", guestId);
      if (uploadedPath) await db.storage.from("website").remove([uploadedPath]);
      if (otherHotelId) await db.from("hotels").delete().eq("id", otherHotelId);
      await db.from("hotels").update({ settings: origSettings }).eq("id", hotelId);
    }
  });
});
