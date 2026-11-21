import { expect, type Page } from "@playwright/test";

export const DEMO = {
  duenia: { email: "duenia.demo@lagiraldilla.local", password: "Demo1234!" },
  recepcion: { email: "recepcion.demo@lagiraldilla.local", password: "Demo1234!" },
};

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByRole("heading", { name: "Panel" })).toBeVisible();
}
