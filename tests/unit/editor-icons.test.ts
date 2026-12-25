import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Centinela de la Fase 1: los símbolos que se usaban como iconos en el marco
 * del editor no pueden volver a aparecer en los textos visibles (se usan los
 * SVG de site-icons.tsx). Se ignoran los comentarios (bloques y de línea con
 * `//` o `*` al inicio), que no se ven en la interfaz.
 */
const GLYPHS = [
  "🛏",
  "🔗",
  "👁",
  "🙈",
  "⌂",
  "⇔",
  "⇕",
  "▢",
  "▲",
  "▼",
  "▾",
  "✕",
  "↑",
  "↓",
  "←",
  "→",
  "↗",
];

const FILES = [
  "src/app/(studio)/dashboard/[hotelId]/website/editor.tsx",
  "src/app/(studio)/dashboard/[hotelId]/website/canvas-editor.tsx",
  "src/app/(studio)/dashboard/[hotelId]/website/pages-panel.tsx",
  "src/app/(studio)/dashboard/[hotelId]/website/pages-board.tsx",
  "src/app/(studio)/dashboard/[hotelId]/website/guest-screens-rail.tsx",
  "src/app/(studio)/dashboard/[hotelId]/website/guest-screens-options.tsx",
];

function visibleText(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return !trimmed.startsWith("//") && !trimmed.startsWith("*");
    })
    .join("\n");
}

describe("marco del editor: sin símbolos como iconos", () => {
  it("ningún archivo del marco usa los glifos reemplazados por site-icons", () => {
    for (const file of FILES) {
      const text = visibleText(readFileSync(join(process.cwd(), file), "utf8"));
      for (const glyph of GLYPHS) {
        expect(text.includes(glyph), `${file} contiene «${glyph}"`).toBe(false);
      }
    }
  });
});
