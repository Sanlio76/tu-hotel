import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regenera `src/plantillas-portal/index.ts` importando cada
 * `<carpeta>/plantilla.json` (`npm run portal:indice`).
 * Correrlo después de agregar, renombrar o quitar una carpeta de plantilla.
 * El índice es estático a propósito: en OpenNext/Cloudflare no hay glob en
 * tiempo de ejecución, así que cada plantilla queda como import explícito.
 */
const raiz = join(process.cwd(), "src", "plantillas-portal");

if (!existsSync(raiz)) {
  console.error(`✗ No existe la carpeta ${raiz}.`);
  process.exit(1);
}

const carpetas = readdirSync(raiz, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(raiz, d.name, "plantilla.json")))
  .map((d) => d.name)
  .sort();

function nombreVar(id: string): string {
  const limpio = id.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const base = /^[0-9]/.test(limpio) ? `t_${limpio}` : limpio || "plantilla";
  return `${base}Json`;
}

const imports = carpetas.map((c) => `import ${nombreVar(c)} from "./${c}/plantilla.json";`);
const lista = carpetas.map((c) => nombreVar(c)).join(", ");

const contenido = `// Generado por scripts/generar-indice-plantillas-portal.ts — NO editar a mano.
// Para agregar una plantilla: crear la carpeta con su plantilla.json y correr
// npm run portal:indice (después, npm run portal:validar).
${imports.join("\n")}

export const PLANTILLAS_PORTAL = [${lista}];
`;

writeFileSync(join(raiz, "index.ts"), contenido, "utf8");
console.log(`✓ index.ts regenerado con ${carpetas.length} plantilla(s): ${carpetas.join(", ")}`);
