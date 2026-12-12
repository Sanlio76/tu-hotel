import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Texto con doble codificación UTF-8 (p. ej. «Auditoría» guardado como
 * «AuditorÃ­a»). Los patrones se arman con escapes para que este archivo no
 * se detecte a sí mismo.
 */
const MOJIBAKE = new RegExp("Ã[\u0080-¿]|â€");

const ROOTS = ["src", "e2e", "scripts"];
const EXTENSIONS = /\.(ts|tsx|css|json|md)$/;

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else if (EXTENSIONS.test(name)) out.push(full);
  }
  return out;
}

describe("codificación del código fuente", () => {
  it("no hay acentos rotos (mojibake) en src, e2e ni scripts", () => {
    const hits: string[] = [];
    for (const root of ROOTS) {
      for (const file of listFiles(root)) {
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (MOJIBAKE.test(line)) hits.push(`${relative(".", file)}:${i + 1}`);
          });
      }
    }
    expect(hits).toEqual([]);
  });
});
