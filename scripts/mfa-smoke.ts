import { existsSync } from "node:fs";
import { createHmac } from "node:crypto";

import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const EMAIL = `mfa-smoke-${Date.now()}@demo.local`;
const PASSWORD = "Demo1234!"; // Credencial ficticia de staging; nunca usar en producción.

function base32Decode(secret: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.toUpperCase().replace(/=+$/, "")) {
    const val = alphabet.indexOf(c);
    if (val < 0) continue;
    bits += val.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

function totp(secret: string, digits = 6): string {
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];
  return (code % 10 ** digits).toString().padStart(digits, "0");
}

async function main() {
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const created = await admin.auth.admin.createUser({
    email: EMAIL,
    password: PASSWORD,
    email_confirm: true,
  });
  if (created.error) throw new Error(`No se pudo crear el usuario: ${created.error.message}`);
  console.log("usuario temporal creado:", EMAIL);

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  // El smoke corre contra la build de producción en 3100.
  const base = "http://localhost:3100";

  // 1) Login
  await page.goto(`${base}/login`);
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/dashboard/);
  console.log("✓ login sin 2FA (sin factor aún)");

  // 2) Enrolar
  await page.goto(`${base}/account/security`);
  await page.getByRole("button", { name: "Activar 2FA" }).click();
  await page.getByText(/Escaneá este código/).waitFor({ timeout: 10000 });
  const secret = (await page.locator("code").first().textContent())?.trim() ?? "";
  if (!secret) throw new Error("No se obtuvo el secret del QR");
  console.log("✓ enrolado, secret obtenido");

  // 3) Verificar con código TOTP
  const code = totp(secret);
  await page.fill('input[placeholder="000000"]', code);
  await page.getByRole("button", { name: "Verificar y activar" }).click();
  await page.getByText("2FA activada").waitFor({ timeout: 10000 });
  console.log("✓ 2FA verificada y activada");

  // 4) Salir y volver a entrar → D-080: no se exige código en local/staging
  await page.goto(`${base}/login`);
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/dashboard/);
  console.log("✓ login sin exigencia de 2FA (requerimiento desactivado)");

  // 5) El desafío sigue disponible si el usuario lo abre manualmente
  await page.goto(`${base}/mfa`);
  const code2 = totp(secret);
  await page.fill('input[placeholder="000000"]', code2);
  await page.getByRole("button", { name: "Verificar" }).click();
  await page.waitForURL(/\/dashboard/);
  console.log("✓ desafío manual completado, entró al panel");

  await browser.close();

  // Cleanup: borrar el usuario temporal
  const { data: list } = await admin.auth.admin.listUsers();
  const user = list.users.find((u) => u.email === EMAIL);
  if (user) {
    await admin.auth.admin.deleteUser(user.id);
    console.log("✓ usuario temporal eliminado");
  }
}

main().catch((e) => {
  console.error("\nFALLÓ el smoke de MFA:", (e as Error).message);
  process.exit(1);
});
