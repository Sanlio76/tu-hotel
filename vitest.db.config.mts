import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/** Suite de base: PostgreSQL efímero y ejecución en serie. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["tests/db/**/*.test.ts"],
    globalSetup: ["./tests/db/global-setup.ts"],
    // Los tests comparten un único PostgreSQL efímero: correr en serie
    // evita carreras (flaky) entre archivos.
    fileParallelism: false,
    pool: "forks",
    hookTimeout: 180_000,
    testTimeout: 60_000,
  },
});
