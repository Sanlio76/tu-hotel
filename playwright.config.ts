import { defineConfig, devices } from "@playwright/test";

/**
 * Las pruebas E2E corren contra la build de producción (`next start`), porque es
 * la que más se parece a lo que se publica. Requiere `npm run build` previo.
 *
 * Importante: no redirigir la salida de `next dev` a un archivo dentro del
 * proyecto (p. ej. `dev.log` en la raíz) — el watcher de archivos lo detecta y
 * entra en un bucle de recompilación que deja "Compiling" parpadeando.
 */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3100",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run start -- -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
