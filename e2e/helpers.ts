import { existsSync } from "node:fs";
import { createHmac } from "node:crypto";

import { type Page } from "@playwright/test";

// Las credenciales viven en .env.local (fuera del repo), nunca en el código.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export type DemoCredential = { email: string; password: string };

function requiredCredential(
  emailKey: string,
  passwordKey: string,
): DemoCredential {
  const email = process.env[emailKey];
  const password = process.env[passwordKey];
  if (!email || !password) {
    throw new Error(
      `E2E: faltan ${emailKey} y ${passwordKey}. Definilas en .env.local o en el entorno.`,
    );
  }
  return { email, password };
}

function optionalCredential(
  emailKey: string,
  passwordKey: string,
): DemoCredential | null {
  const email = process.env[emailKey];
  const password = process.env[passwordKey];
  return email && password ? { email, password } : null;
}

export const DEMO = {
  /** Cuenta con control total del hotel demo (hotel_admin). */
  owner: requiredCredential("E2E_HOTEL_ADMIN_EMAIL", "E2E_HOTEL_ADMIN_PASSWORD"),
  /** Opcionales: habilitan las pruebas de permisos por rol. */
  reception: optionalCredential("E2E_RECEPTION_EMAIL", "E2E_RECEPTION_PASSWORD"),
  content: optionalCredential("E2E_CONTENT_EMAIL", "E2E_CONTENT_PASSWORD"),
};

/**
 * Cuenta platform admin de la suite E2E: la crea/asegura el global-setup
 * (staging). Password por entorno o, por defecto, la de la dueña demo.
 */
export const PLATFORM_ADMIN: DemoCredential = {
  email:
    process.env.E2E_PLATFORM_ADMIN_EMAIL ?? "e2e-platform@lagiraldilla.local",
  password:
    process.env.E2E_PLATFORM_ADMIN_PASSWORD ??
    process.env.E2E_HOTEL_ADMIN_PASSWORD ??
    "",
};

function base32Decode(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = value.replace(/=+$/, "").toUpperCase();
  let bits = 0;
  let buffer = 0;
  const bytes: number[] = [];

  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index < 0) continue;
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/** TOTP de 6 dígitos (SHA-1, 30 s), suficiente para la suite local. */
export function totp(secret: string, at: number = Date.now()): string {
  const counter = Math.floor(at / 1000 / 30);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));

  const digest = createHmac("sha1", base32Decode(secret))
    .update(message)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const value =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return String(value % 1_000_000).padStart(6, "0");
}

/**
 * Inicia sesión. Si aparece la pantalla de enrolamiento (por ejemplo al
 * reactivar el requerimiento en producción), usa el secreto que muestra la UI.
 * En local/staging no debería aparecer: D-080 desactivó la exigencia.
 */
export async function login(
  page: Page,
  email: string,
  password: string,
): Promise<{ enrolledMfa: boolean }> {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/dashboard" ||
      url.pathname.startsWith("/dashboard/") ||
      url.pathname.startsWith("/admin") ||
      url.pathname.startsWith("/editor") ||
      url.pathname.startsWith("/account/security") ||
      url.pathname === "/mfa",
  );

  let enrolledMfa = false;

  if (page.url().includes("/account/security")) {
    enrolledMfa = true;
    await page.getByRole("button", { name: "Activar 2FA" }).click();
    const secret = (await page.locator("code").first().innerText()).trim();
    const input = page.locator('input[placeholder="000000"]');
    await input.waitFor();
    await input.fill(totp(secret));
    await page.getByRole("button", { name: "Verificar y activar" }).click();
    await page.getByText("2FA activada").waitFor();

    await page.goto("/dashboard");
    await page.waitForURL(/\/dashboard/);
  }

  if (page.url().includes("/mfa")) {
    throw new Error(
      "La cuenta tiene un factor previo y la suite no conserva su secreto.",
    );
  }

  return { enrolledMfa };
}
