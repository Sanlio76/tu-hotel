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

const PHOTO = "https://ejemplo.test/qa-foto-habitacion.jpg";

/** E.136: foto opcional de cada habitación, en su panel (migración 0125). */
test.describe("Alojamiento: foto de habitación (E.136)", () => {
  test("guarda la foto desde el panel, la vuelve a mostrar y rechaza un enlace inválido", async ({ page }) => {
    test.skip(!DEMO.owner.password, "falta E2E_HOTEL_ADMIN_PASSWORD");
    test.setTimeout(90_000);
    const { data: hotel } = await admin.from("hotels").select("id").eq("slug", "demo-giraldilla").single();
    const hotelId = hotel!.id as string;
    const { data: room } = await admin
      .from("rooms")
      .select("id, code, photo_url")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("sort_order")
      .limit(1)
      .single();
    const original = (room!.photo_url as string | null) ?? null;
    const panelUrl = `/dashboard/${hotelId}/rooms?tab=habitaciones&edit=${room!.id}`;
    const label = `Foto de la habitación ${room!.code} (opcional)`;

    try {
      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto(panelUrl);
      const panel = page.getByRole("dialog", { name: `Habitación ${room!.code}` });
      await expect(panel.getByRole("heading", { name: "Foto (opcional)" })).toBeVisible();
      await panel.getByLabel(label).fill(PHOTO);
      await expect(panel.getByRole("img", { name: "Vista previa de la foto" })).toHaveAttribute("src", PHOTO);
      await page.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(page.getByText(/Habitación actualizada/)).toBeVisible({ timeout: 20000 });

      const { data: saved } = await admin.from("rooms").select("photo_url").eq("id", room!.id).single();
      expect(saved!.photo_url).toBe(PHOTO);
      await page.goto(panelUrl);
      await expect(page.getByLabel(label)).toHaveValue(PHOTO);

      // Un enlace que no es http/https: el servidor lo rechaza y no cambia la foto.
      await page.getByLabel(label).fill("ftp://ejemplo.test/x.jpg");
      await page.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(
        page.getByText("La foto debe ser un enlace http:// o https:// (máximo 500 caracteres)."),
      ).toBeVisible({ timeout: 20000 });
      const { data: after } = await admin.from("rooms").select("photo_url").eq("id", room!.id).single();
      expect(after!.photo_url).toBe(PHOTO);
    } finally {
      await admin.from("rooms").update({ photo_url: original }).eq("id", room!.id);
    }
  });
});
