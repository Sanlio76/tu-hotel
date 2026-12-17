import { existsSync } from "node:fs";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { DEMO, login } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

test.describe("Notificaciones: borrar una y borrar leídas (0147)", () => {
  test("la baja lógica quita de la lista y del contador sin tocar las no leídas", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const db = admin();
    const { data: hotel } = await db
      .from("hotels")
      .select("id")
      .eq("slug", "demo-giraldilla")
      .single();
    const hotelId = hotel!.id as string;
    const stamp = Date.now();
    const titles = {
      individual: `QA Borrado individual ${stamp}`,
      read: `QA Borrado leída ${stamp}`,
      unread: `QA Borrado no leída ${stamp}`,
    };
    const ids: string[] = [];

    try {
      const seed = await db
        .from("notifications")
        .insert([
          { hotel_id: hotelId, type: "info", title: titles.individual, body: "qa", read: false },
          { hotel_id: hotelId, type: "info", title: titles.read, body: "qa", read: true },
          { hotel_id: hotelId, type: "info", title: titles.unread, body: "qa", read: false },
        ])
        .select("id");
      if (seed.error) throw new Error(`No se pudo sembrar QA: ${seed.error.message}`);
      for (const row of seed.data ?? []) ids.push(row.id as string);
      expect(ids).toHaveLength(3);

      await login(page, DEMO.owner.email, DEMO.owner.password);
      await page.goto("/dashboard/notifications");
      await expect(page.getByText(titles.individual)).toBeVisible();
      await expect(page.getByText(titles.read)).toBeVisible();
      await expect(page.getByText(titles.unread)).toBeVisible();

      // Borrar una sola (con confirmación en dos pasos).
      const fila = page.locator("li", { hasText: titles.individual });
      await fila.getByRole("button", { name: "Borrar", exact: true }).click();
      await fila.getByRole("button", { name: "Sí, borrar", exact: true }).click();
      await expect(page.getByText(titles.individual)).toHaveCount(0, { timeout: 20_000 });

      // Borrar leídas: la leída desaparece y la no leída queda.
      await page.getByRole("button", { name: "Borrar leídas", exact: true }).click();
      await page.getByRole("button", { name: "Sí, borrar leídas", exact: true }).click();
      await expect(page.getByText(titles.read)).toHaveCount(0, { timeout: 20_000 });
      await expect(page.getByText(titles.unread)).toBeVisible();

      // En base: baja lógica (deleted_at puesto), la no leída intacta.
      const { data: rows } = await db
        .from("notifications")
        .select("title, deleted_at")
        .in("id", ids);
      const byTitle = new Map((rows ?? []).map((r) => [r.title as string, r.deleted_at]));
      expect(byTitle.get(titles.individual)).not.toBeNull();
      expect(byTitle.get(titles.read)).not.toBeNull();
      expect(byTitle.get(titles.unread)).toBeNull();
    } finally {
      if (ids.length > 0) await db.from("notifications").delete().in("id", ids);
    }
  });
});
