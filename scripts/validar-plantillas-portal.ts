import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { validarPlantillasPortal } from "../src/lib/portal-template-validar";

/**
 * Valida todas las plantillas de `src/plantillas-portal/<id>/plantilla.json`
 * (`npm run portal:validar`). Sale con código 1 y mensajes en español si
 * algo está mal. La misma validación corre en la prueba unitaria.
 */
const raiz = join(process.cwd(), "src", "plantillas-portal");

if (!existsSync(raiz)) {
  console.error(`✗ No existe la carpeta ${raiz}.`);
  process.exit(1);
}

const carpetas = readdirSync(raiz, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const items: Array<{ carpeta: string; datos: unknown }> = [];
const errores: string[] = [];

for (const carpeta of carpetas) {
  const ruta = join(raiz, carpeta, "plantilla.json");
  if (!existsSync(ruta)) continue;
  try {
    items.push({ carpeta, datos: JSON.parse(readFileSync(ruta, "utf8")) });
  } catch (e) {
    errores.push(
      `[${carpeta}] plantilla.json no es JSON válido: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
}

if (items.length === 0 && errores.length === 0) {
  errores.push("No se encontró ninguna carpeta con plantilla.json en src/plantillas-portal.");
}

const indice = join(raiz, "index.ts");
if (!existsSync(indice)) {
  errores.push(
    "Falta src/plantillas-portal/index.ts: corré `npm run portal:indice` para generarlo.",
  );
} else {
  const contenido = readFileSync(indice, "utf8");
  for (const { carpeta } of items) {
    if (!contenido.includes(`./${carpeta}/plantilla.json`)) {
      errores.push(
        `[${carpeta}] No está en index.ts: corré \`npm run portal:indice\` para regenerarlo.`,
      );
    }
  }
}

errores.push(...validarPlantillasPortal(items));

if (errores.length > 0) {
  console.error(`Plantillas del portal con problemas (${errores.length}):`);
  for (const error of errores) console.error(`  ✗ ${error}`);
  process.exit(1);
}

console.log(`✓ ${items.length} plantilla(s) del portal válida(s): ${items.map((i) => i.carpeta).join(", ")}`);
