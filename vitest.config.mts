import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/** Suite unitaria: no arranca PostgreSQL ni toca la base. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    pool: "forks",
  },
});
