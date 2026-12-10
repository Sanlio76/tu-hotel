import { expect, test } from "@playwright/test";

test.describe("sitio público", () => {
  test("renderiza el hotel por slug", async ({ page }) => {
    await page.goto("/h/demo-giraldilla");

    // Texto vigente del sitio demo publicado (rediseño en el editor).
    await expect(page.getByText("Conocé nuestros espacios")).toBeVisible();
    await expect(page.getByText("Habitaciones")).toBeVisible();
  });

  test("un hotel no publicado no es accesible", async ({ page }) => {
    await page.goto("/h/demo-otro-hotel");
    // El hotel no publicado no se lee (RLS): no muestra su contenido.
    // En producción `notFound()` devuelve 200 por streaming, así que se
    // verifica el contenido, no el código de estado.
    await expect(page.getByRole("heading", { name: "Página no encontrada" })).toBeVisible();
    await expect(page.getByText("Hotel Demo Otro")).toHaveCount(0);
  });

  test("solicitud de reserva web crea una pendiente", async ({ page }) => {
    await page.goto("/h/demo-giraldilla");

    await page.fill('input[name="guestName"]', "QA E2E");
    await page.fill('input[name="guestEmail"]', `qa-e2e-${Date.now()}@demo.local`);
    await page.selectOption('select[name="categoryId"]', { label: "Habitación Doble" });
    await page.fill('input[name="checkIn"]', "2028-06-10");
    await page.fill('input[name="checkOut"]', "2028-06-12");
    await page.getByRole("button", { name: "Enviar solicitud" }).click();

    await expect(page.getByText("Solicitud recibida")).toBeVisible();
  });
});
