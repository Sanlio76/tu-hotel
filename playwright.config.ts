import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

// Credenciales de las cuentas demo (fuera del repo).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

/**
 * Las pruebas E2E corren contra la build local (`next start`). `npm run test:e2e`
 * encadena `npm run build`; `E2E_PORT` permite usar otro puerto.
 *
 * Importante: no redirigir la salida de `next dev` a un archivo dentro del
 * proyecto (p. ej. `dev.log` en la raíz) — el watcher de archivos lo detecta y
 * entra en un bucle de recompilación que deja "Compiling" parpadeando.
 */
const port = process.env.E2E_PORT ?? "3100";
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run start -- -p ${port}`,
    url: baseURL,
    // No reutilizar un servidor viejo: la corrida debe usar la build recién hecha.
    reuseExistingServer: false,
    timeout: 60_000,
    // El asistente local debe estar disponible aunque el entorno no lo defina.
    env: {
      AI_ENABLED: "true",
      AI_PROVIDER: "mock",
      // Igual que en Cloudflare: la IP sale solo de esta cabecera (anti-spam de Agenda).
      TRUSTED_IP_HEADER: "cf-connecting-ip",
      // Webhook de Agenda: secreto ficticio solo para probar el rechazo sin firma.
      PLATFORM_MP_WEBHOOK_SECRET: "e2e-agenda-webhook-secret",
      PLATFORM_MP_ACCESS_TOKEN: "TEST-E2E-TOKEN",
    },
  },
});
