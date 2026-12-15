import { videoRefOf } from "./video-embed";

/**
 * Validación de una plantilla de sitio en formato carpeta
 * (`src/plantillas-sitio/<id>/plantilla.json`), Paquete de plantillas por carpeta.
 *
 * La comparten el script `npm run plantilla:validar` y la prueba unitaria que
 * corre sobre todas las plantillas cargadas. Todos los mensajes están en
 * español y pensados para que una IA (o una persona) corrija el JSON sin
 * adivinar: cada problema dice qué campo está mal y qué se espera.
 */

const OBJECT_TYPES = new Set([
  "text",
  "image",
  "booking",
  "shape",
  "path",
  "carousel",
  "button",
  "video",
]);

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const SAFE_COLOR =
  /^(#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?|none|transparent|rgba?\([\d.,%\s]+\)|hsla?\([\d.,%\s]+deg?\))$/;
const SECRET_LIKE =
  /(sk-[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{12,}|BEGIN [A-Z ]*PRIVATE KEY|api[_-]?key\s*[:=]|password\s*[:=]|client[_-]?secret\s*[:=])/i;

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

/** Valida una plantilla ya parseada. `carpeta` es el nombre de su carpeta (si se conoce). */
export function validarPlantilla(raw: unknown, carpeta?: string): string[] {
  const errores: string[] = [];
  const err = (msg: string) => errores.push(carpeta ? `[${carpeta}] ${msg}` : msg);

  if (!isObject(raw)) {
    err("La plantilla debe ser un objeto JSON con id, name, description, category, theme y canvas.");
    return errores;
  }

  for (const campo of ["id", "name", "description", "category"] as const) {
    if (!textoNoVacio(raw[campo])) err(`Falta el campo obligatorio «${campo}» (texto no vacío).`);
  }
  if (textoNoVacio(raw.id) && carpeta && raw.id !== carpeta) {
    err(`El «id» (${String(raw.id)}) debe ser igual al nombre de la carpeta (${carpeta}).`);
  }

  const theme = raw.theme;
  if (!isObject(theme)) {
    err("Falta el campo obligatorio «theme» (objeto con colores y tipografía).");
  } else {
    for (const campo of ["primary", "accent", "background", "text"] as const) {
      const v = theme[campo];
      if (!(typeof v === "string" && HEX6.test(v))) {
        err(`theme.${campo} debe ser un color hexadecimal de 6 dígitos (ej. "#134e48").`);
      }
    }
    if (theme.font !== "sans" && theme.font !== "serif") {
      err('theme.font debe ser "sans" o "serif".');
    }
  }

  const canvas = raw.canvas;
  if (!isObject(canvas)) {
    err("Falta el campo obligatorio «canvas» (objeto con width, height, background y objects).");
    return errores;
  }
  if (!(typeof canvas.width === "number" && canvas.width > 0 && canvas.width <= 1200)) {
    err("canvas.width debe ser un número hasta 1200 (el habitual es 1200).");
  }
  if (!(typeof canvas.height === "number" && canvas.height > 0)) {
    err("canvas.height debe ser un número positivo.");
  }
  if (!(typeof canvas.background === "string" && HEX6.test(canvas.background))) {
    err('canvas.background debe ser un color hexadecimal de 6 dígitos (ej. "#f8f4eb").');
  }

  const objects = canvas.objects;
  if (!Array.isArray(objects) || objects.length === 0) {
    err("canvas.objects debe ser una lista no vacía de objetos.");
    return errores;
  }

  const ids = new Set<string>();
  let reservas = 0;

  objects.forEach((obj, index) => {
    const donde =
      isObject(obj) && textoNoVacio(obj.id) ? `objeto «${String(obj.id)}»` : `objeto nº ${index + 1}`;
    if (!isObject(obj)) {
      err(`El ${donde} debe ser un objeto JSON.`);
      return;
    }
    if (!textoNoVacio(obj.id)) {
      err(`El ${donde} no tiene «id»: cada objeto necesita un id único (ej. "hero-titulo").`);
    } else if (ids.has(String(obj.id))) {
      err(`El ${donde} repite un id ya usado: los ids de objeto deben ser únicos.`);
    } else {
      ids.add(String(obj.id));
    }

    if (!(typeof obj.type === "string" && OBJECT_TYPES.has(obj.type))) {
      err(`El ${donde} tiene un «type» inválido (${String(obj.type)}). Tipos válidos: ${[...OBJECT_TYPES].join(", ")}.`);
    }
    if (obj.type === "booking") reservas += 1;

    const { x, y, w, h } = obj;
    if (
      ![x, y, w, h].every((n) => typeof n === "number" && Number.isFinite(n)) ||
      (x as number) < 0 ||
      (y as number) < 0 ||
      (w as number) <= 0 ||
      (h as number) <= 0
    ) {
      err(`El ${donde} debe tener x/y ≥ 0 y w/h > 0 (números).`);
    } else if ((x as number) + (w as number) > (canvas.width as number)) {
      err(
        `El ${donde} se sale del ancho del lienzo (${String(canvas.width)}): x + w = ${(x as number) + (w as number)}.`,
      );
    }

    for (const campoColor of ["fill", "stroke", "color"] as const) {
      const v = obj[campoColor];
      if (v !== undefined && !(typeof v === "string" && SAFE_COLOR.test(v))) {
        err(`El ${donde} tiene un color inválido en «${campoColor}» (${String(v)}): usá hex, none, transparent o rgb/rgba.`);
      }
    }

    if (obj.type === "image") {
      if (obj.placeholder === true) {
        if (!textoNoVacio(obj.alt)) {
          err(`El ${donde} es una foto marcadora pero no dice qué foto va: completá «alt» (ej. "Foto de la fachada").`);
        }
        if (typeof obj.url === "string" && obj.url.trim() !== "") {
          err(`El ${donde} es un marcador (placeholder) pero trae «url»: en una plantilla las fotos van solo como marcadores, sin dirección.`);
        }
      } else {
        err(`El ${donde} es una imagen sin marcar: en una plantilla las fotos van como marcadores («placeholder»: true, sin «url»).`);
      }
    }
    if (obj.placeholder === true && obj.type !== "image") {
      err(`El ${donde} tiene «placeholder» pero no es de tipo image: solo las fotos se marcan.`);
    }

    if (obj.type === "video" && !videoRefOf(obj as { videoProvider?: string; videoId?: string })) {
      err(`El ${donde} es un video sin identificador válido: cargá «videoId» + «videoProvider» (youtube/vimeo) con el formato de src/lib/video-embed.ts.`);
    }
  });

  if (reservas !== 1) {
    err(`La plantilla debe tener exactamente una sección de reservas (objeto type "booking") y tiene ${reservas}.`);
  }

  // Sin URLs externas ni secretos en ningún texto de la plantilla.
  const textos: Array<{ ruta: string; texto: string }> = [];
  recolectarTextos(raw, "plantilla", textos);
  for (const { ruta, texto } of textos) {
    if (/:\/\//.test(texto) || texto.trim().startsWith("//")) {
      err(`Texto con URL externa en ${ruta}: las plantillas no llevan direcciones (las fotos van como marcadores).`);
      break;
    }
    if (SECRET_LIKE.test(texto)) {
      err(`Posible secreto en ${ruta}: las plantillas no deben contener claves ni contraseñas.`);
      break;
    }
  }

  return errores;
}

/** Valida un conjunto de plantillas: cada una más ids únicos entre sí. */
export function validarPlantillas(items: Array<{ carpeta: string; datos: unknown }>): string[] {
  const errores: string[] = [];
  const ids = new Map<string, string>();
  for (const { carpeta, datos } of items) {
    errores.push(...validarPlantilla(datos, carpeta));
    if (isObject(datos) && textoNoVacio(datos.id)) {
      const anterior = ids.get(datos.id);
      if (anterior) {
        errores.push(`[${carpeta}] El id «${datos.id}» ya lo usa la carpeta «${anterior}»: los ids de plantilla deben ser únicos.`);
      } else {
        ids.set(datos.id, carpeta);
      }
    }
  }
  return errores;
}
