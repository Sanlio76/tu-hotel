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

/** Primera migración que debe estar libre de mojibake (las anteriores ya están aplicadas). */
const FIRST_CHECKED_MIGRATION = 102;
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

  it("no hay acentos rotos en las migraciones nuevas (desde la 0102)", () => {
    // Las migraciones ya aplicadas (hasta la 0101) no se tocan aunque tengan
    // textos rotos: se corrigen con migraciones nuevas (p. ej. 0102, H3).
    const dir = join("supabase", "migrations");
    const hits: string[] = [];
    for (const name of readdirSync(dir)) {
      const number = Number(name.slice(0, 4));
      if (!name.endsWith(".sql") || !Number.isInteger(number) || number < FIRST_CHECKED_MIGRATION) continue;
      readFileSync(join(dir, name), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (MOJIBAKE.test(line)) hits.push(`${name}:${i + 1}`);
        });
    }
    expect(hits).toEqual([]);
  });
});
