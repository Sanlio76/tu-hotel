import { guestPortalLayoutSchema } from "./guest-portal-layout";

/**
 * Validación de una plantilla del portal en formato carpeta
 * (`src/plantillas-portal/<id>/plantilla.json`), Paquete 26 M5.
 *
 * La comparten el script `npm run portal:validar` y la prueba unitaria que
 * corre sobre todas las plantillas cargadas (mismo patrón que las plantillas
 * de sitio). Mensajes en español, pensados para corregir el JSON sin
 * adivinar.
 */

const SECRET_LIKE =
  /(sk-[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{12,}|BEGIN [A-Z ]*PRIVATE KEY|api[_-]?key\s*[:=]|client[_-]?secret\s*[:=]|password\s*[:=])/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textoNoVacio(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function recolectarTextos(value: unknown, ruta: string, out: Array<{ ruta: string; texto: string }>) {
  if (typeof value === "string") {
    out.push({ ruta, texto: value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => recolectarTextos(item, `${ruta}[${i}]`, out));
    return;
  }
  if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) recolectarTextos(v, `${ruta}.${k}`, out);
  }
}

/** Valida una plantilla ya parseada. `carpeta` es el nombre de su carpeta. */
export function validarPlantillaPortal(raw: unknown, carpeta?: string): string[] {
  const errores: string[] = [];
  const err = (msg: string) => errores.push(carpeta ? `[${carpeta}] ${msg}` : msg);

  if (!isObject(raw)) {
    err("La plantilla debe ser un objeto JSON con id, name, description y layout.");
    return errores;
  }

  for (const campo of ["id", "name", "description"] as const) {
    if (!textoNoVacio(raw[campo])) err(`Falta el campo obligatorio «${campo}» (texto no vacío).`);
  }
  if (textoNoVacio(raw.id) && carpeta && raw.id !== carpeta) {
    err(`El «id» (${String(raw.id)}) debe ser igual al nombre de la carpeta (${carpeta}).`);
  }

  const layout = raw.layout;
  if (!isObject(layout)) {
    err("Falta el campo obligatorio «layout» (objeto con la forma del layout del portal: { v: 1, pages: [...] }).");
    return errores;
  }

  const parsed = guestPortalLayoutSchema.safeParse(layout);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 5)) {
      err(`layout.${issue.path.join(".")} ${issue.message}`);
    }
    return errores;
  }

  // Ids de bloque únicos por página y exactamente un PIN en la primera página.
  for (const page of parsed.data.pages) {
    const ids = page.blocks.map((b) => b.id);
    const duplicados = ids.filter((id, i) => ids.indexOf(id) !== i);
    for (const id of [...new Set(duplicados)]) {
      err(`La página «${page.id}» repite el id de bloque «${id}».`);
    }
  }
  const pines = parsed.data.pages[0]?.blocks.filter((b) => b.type === "pin") ?? [];
  if (pines.length !== 1) {
    err("La primera página debe tener exactamente un bloque «pin» (el código de cargo).");
  }

  // Sin URLs externas ni secretos en ningún texto: las direcciones de ejemplo
  // van con anfitrión entre corchetes (https://[tu-hotel]/…), que el hotel
  // reemplaza por la suya al aplicar la plantilla.
  const textos: Array<{ ruta: string; texto: string }> = [];
  recolectarTextos(raw, "", textos);
  for (const { ruta, texto } of textos) {
    if (/https:\/\//.test(texto) && !/^https:\/\/\[/.test(texto.trim())) {
      err(`${ruta} tiene una URL externa («${texto.slice(0, 48)}»): usá un marcador https://[tu-hotel]/… o sacala.`);
    }
    if (/http:\/\//.test(texto) || /(^|\s)tel:/.test(texto) || texto.includes("wa.me")) {
      err(`${ruta} no debe tener enlaces reales (tel:/wa.me/http): la plantilla va sin datos reales.`);
    }
    if (SECRET_LIKE.test(texto)) {
      err(`${ruta} parece contener un secreto («${texto.slice(0, 40)}»).`);
    }
  }

  return errores;
}

/** Valida el conjunto: además de cada plantilla, los ids no se repiten entre carpetas. */
export function validarPlantillasPortal(
  items: Array<{ carpeta: string; datos: unknown }>,
): string[] {
  const errores: string[] = [];
  const vistos = new Map<string, string>();
  for (const { carpeta, datos } of items) {
    errores.push(...validarPlantillaPortal(datos, carpeta));
    if (isObject(datos) && textoNoVacio(datos.id)) {
      const otra = vistos.get(datos.id);
      if (otra) errores.push(`[${carpeta}] El id «${datos.id}» ya lo usa la carpeta ${otra}.`);
      else vistos.set(datos.id, carpeta);
    }
  }
  return errores;
}
