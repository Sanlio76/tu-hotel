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
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
    pool: "forks",
    coverage: {
      provider: "v8",
      include: [
        "src/lib/canvas-objects.ts",
        "src/lib/canvas-units.ts",
        "src/lib/canvas-geometry.ts",
        "src/lib/editor-history.ts",
        "src/lib/website-links.ts",
        "src/lib/website-board.ts",
      ],
      reporter: ["text", "json-summary"],
      reportsDirectory: "coverage",
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 80,
        statements: 90,
      },
    },
  },
});
