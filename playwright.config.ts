import { defineConfig, devices } from "@playwright/test";

/**
 * Las pruebas E2E corren contra la build de producción (`next start`), no contra
 * `next dev`: en modo dev (Turbopack) los formularios con server actions presentan
 * un bucle de navegación en Next.js 16. Antes de correrlas: `npm run build`.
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
