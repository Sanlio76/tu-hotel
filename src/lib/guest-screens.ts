import { z } from "zod";

/**
 * Configuración de las pantallas del huésped por plantilla (Etapas 1-4).
 *
 * Viaja DENTRO del JSON de `website_content` (clave opcional `guestScreens`),
 * así hereda borrador/publicado, permisos y guardado actuales sin migración.
 * Un solo estilo para todas las pantallas (`style`); por pantalla solo van
 * sus partes. Ausencia de la clave = pantallas actuales sin cambios.
 *
 * Etapa 2 (reservado, todavía sin uso al mostrar): opciones globales
 * (letras, bordes) y textos/foto por parte. Etapa 3 (reservado): posición
 * libre por parte. Los campos quedan previstos en el tipo y el esquema
 * (passthrough) para no rehacer el guardado después.
 */

export const GUEST_SCREEN_IDS = [
  "elegir",
  "datos",
  "pago",
  "confirmacion",
  "mi-estadia",
] as const;
export type GuestScreenId = (typeof GUEST_SCREEN_IDS)[number];

export type GuestPartDef = {
  id: string;
  /** Obligatoria: no se puede borrar ni ocultar (también lo exige el servidor al guardar). */
  required: boolean;
};

/** Parte de una pantalla ya resuelta para mostrar (orden y visibilidad efectivos). */
export type ResolvedGuestPart = GuestPartDef & { visible: boolean };

/**
 * Catálogo de partes por pantalla. Las obligatorias son las necesarias para
 * reservar/pagar o para entender la pantalla (en Mi estadía, el área de
 * bloques configurados por el hotel). El resto puede ocultarse en la
 * edición básica (Etapa 2).
 */
export const GUEST_PARTS: Record<GuestScreenId, GuestPartDef[]> = {
  elegir: [
    { id: "hero", required: false },
    { id: "buscador", required: true },
    { id: "categorias", required: true },
    { id: "resumen", required: false },
  ],
  datos: [{ id: "formulario", required: true }],
  pago: [
    { id: "resumen", required: true },
    { id: "opciones", required: true },
    { id: "acciones", required: true },
  ],
  confirmacion: [
    { id: "hero", required: false },
    { id: "resultado", required: true },
  ],
  "mi-estadia": [
    { id: "hero", required: false },
    { id: "bloques", required: true },
    { id: "compartir", required: false },
    { id: "llegada", required: false },
    { id: "wifi", required: false },
    { id: "cuenta", required: true },
    { id: "whatsapp", required: false },
  ],
};

/**
 * En Galería, el aviso `ok` «Solicitud recibida.» sobra cuando ya se ve la
 * tarjeta de confirmación (con `code`): recién ahí se oculta. Cualquier otro
 * mensaje (p. ej. «Pago recibido») se muestra siempre.
 */
export function hideReservarOkAlert(
  galeria: boolean,
  code: string | undefined,
  ok: string | undefined,
): boolean {
  return galeria && Boolean(code) && ok === "Solicitud recibida.";
}

/** Verde de WhatsApp en las pantallas del huésped: siempre este, con o sin estilo. */
export const GUEST_WHATSAPP_GREEN = "#178a4a";

/**
 * Pone (o saca) el estilo único de todas las pantallas del huésped en un
 * contenido, conservando partes/opciones ya guardadas. Sin estilo, la
 * clave queda solo si conserva partes u opciones (si no, se elimina).
 */
export function withGuestStyle<T extends Record<string, unknown>>(
  content: T,
  style: "galeria" | undefined,
): T {
  const current = isRecord(content.guestScreens)
    ? (content.guestScreens as Record<string, unknown>)
    : {};
  if (!style && !current.screens && !current.options) {
    const copy: Record<string, unknown> = { ...content };
    delete copy.guestScreens;
    return copy as T;
  }
  const next: Record<string, unknown> = { ...current, version: 1 };
  if (style) next.style = style;
  else delete next.style;
  return { ...content, guestScreens: next } as T;
}

export type GuestPhotoPosition = "top" | "center" | "bottom";

export type GuestPartConfig = {
  id: string;
  /** Solo las opcionales pueden venir ocultas; en las obligatorias se ignora. */
  visible?: boolean;
  // --- Etapa 2: textos y foto de la parte (ES; el EN es opcional por campo) ---
  title?: string;
  titleEn?: string;
  buttonLabel?: string;
  buttonLabelEn?: string;
  photoUrl?: string | null;
  photoPosition?: GuestPhotoPosition;
  // --- Etapa 3 (previsto, sin uso todavía): posición libre ---
  x?: number;
  y?: number;
  w?: number;
  [key: string]: unknown;
};

export type GuestScreenConfig = {
  parts?: GuestPartConfig[];
  [key: string]: unknown;
};

/** Opciones globales de la edición básica (Etapa 2). Sin `borders` guardado mandan los del estilo. */
export type GuestScreensOptions = {
  font?: "sans" | "serif";
  borders?: "estilo" | "rectos" | "redondeados";
  [key: string]: unknown;
};

export type GuestScreens = {
  version: 1;
  /** Un solo estilo para todas las pantallas. Sin estilo = pantallas de hoy. */
  style?: "galeria";
  screens?: Partial<Record<GuestScreenId, GuestScreenConfig>>;
  options?: GuestScreensOptions;
  [key: string]: unknown;
};

const guestPartSchema = z
  .object({
    id: z.string().min(1).max(60),
    visible: z.boolean().optional(),
    title: z.string().max(200).optional(),
    titleEn: z.string().max(200).optional(),
    buttonLabel: z.string().max(80).optional(),
    buttonLabelEn: z.string().max(80).optional(),
    photoUrl: z.string().max(2048).nullable().optional(),
    photoPosition: z.enum(["top", "center", "bottom"]).optional(),
    x: z.number().finite().optional(),
    y: z.number().finite().optional(),
    w: z.number().finite().optional(),
  })
  .passthrough();

export const guestScreensSchema = z
  .object({
    version: z.literal(1),
    style: z.enum(["galeria"]).optional(),
    screens: z
      .object({
        elegir: z.object({ parts: z.array(guestPartSchema).max(40).optional() }).passthrough().optional(),
        datos: z.object({ parts: z.array(guestPartSchema).max(40).optional() }).passthrough().optional(),
        pago: z.object({ parts: z.array(guestPartSchema).max(40).optional() }).passthrough().optional(),
        confirmacion: z
          .object({ parts: z.array(guestPartSchema).max(40).optional() })
          .passthrough()
          .optional(),
        "mi-estadia": z
          .object({ parts: z.array(guestPartSchema).max(40).optional() })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
    options: z
      .object({
        font: z.enum(["sans", "serif"]).optional(),
        borders: z.enum(["estilo", "rectos", "redondeados"]).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

/** Sanea una clave `guestScreens` cruda: válida → datos; inválida → undefined. */
export function sanitizeGuestScreens(raw: unknown): GuestScreens | undefined {
  const parsed = guestScreensSchema.safeParse(raw);
  return parsed.success ? (parsed.data as GuestScreens) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Quita la clave `guestScreens` si viene inválida, para que el contenido del
 * sitio nunca caiga al lienzo vacío por este motivo: el resto del contenido
 * se valida y se muestra igual (Etapa 1, punto 3).
 */
export function stripInvalidGuestScreens<T>(content: T): T {
  if (!isRecord(content) || !("guestScreens" in content)) return content;
  const clean = sanitizeGuestScreens(content.guestScreens);
  const copy: Record<string, unknown> = { ...content };
  if (clean) copy.guestScreens = clean;
  else delete copy.guestScreens;
  return copy as T;
}

export function guestScreensOf(content: unknown): GuestScreens | undefined {
  if (!isRecord(content)) return undefined;
  return sanitizeGuestScreens(content.guestScreens);
}

/**
 * Orden efectivo de las partes de una pantalla para mostrar:
 * respeta el orden guardado, ignora ids desconocidos y duplicados, y las
 * obligatorias aparecen siempre (aunque el dato no las traiga o las traiga
 * ocultas). Las opcionales respetan `visible: false` guardado.
 */
export function resolveGuestParts(
  screen: GuestScreenId,
  config: GuestScreenConfig | undefined,
): ResolvedGuestPart[] {
  const catalog = GUEST_PARTS[screen];
  const byId = new Map(catalog.map((def) => [def.id, def]));
  const catalogIndex = new Map(catalog.map((def, i) => [def.id, i]));
  const result: ResolvedGuestPart[] = [];
  const seen = new Set<string>();

  for (const part of config?.parts ?? []) {
    const def = byId.get(part.id);
    if (!def || seen.has(def.id)) continue;
    seen.add(def.id);
    result.push({
      ...def,
      visible: def.required ? true : part.visible !== false,
    });
  }

  for (const def of catalog) {
    if (seen.has(def.id)) continue;
    seen.add(def.id);
    // Insertar en su posición de catálogo respecto de las ya presentes.
    let idx = 0;
    for (let i = 0; i < result.length; i++) {
      if ((catalogIndex.get(result[i].id) ?? 0) < (catalogIndex.get(def.id) ?? 0)) idx = i + 1;
    }
    result.splice(idx, 0, { ...def, visible: true });
  }

  // Restricción de la edición básica: el buscador va siempre antes que las
  // habitaciones (si el guardado las trae al revés, al mostrar se corrige).
  if (screen === "elegir") {
    const buscadorIdx = result.findIndex((p) => p.id === "buscador");
    const categoriasIdx = result.findIndex((p) => p.id === "categorias");
    if (buscadorIdx > categoriasIdx && categoriasIdx !== -1) {
      const [buscador] = result.splice(buscadorIdx, 1);
      result.splice(result.findIndex((p) => p.id === "categorias"), 0, buscador!);
    }
  }

  return result;
}

/**
 * Validación de servidor al guardar: catálogo cerrado por pantalla,
 * sin ids repetidos y ninguna obligatoria oculta. Devuelve el mensaje de
 * error o null si está bien (el estilo ya lo valida el esquema).
 */
export function guestScreensSaveError(raw: unknown): string | null {
  if (raw === undefined) return null;
  const gs = sanitizeGuestScreens(raw);
  if (!gs) return "El contenido del sitio no tiene un formato válido.";
  if (!gs.screens) return null;
  for (const screen of GUEST_SCREEN_IDS) {
    const parts = gs.screens[screen]?.parts;
    if (!parts) continue;
    const byId = new Map(GUEST_PARTS[screen].map((d) => [d.id, d]));
    const seen = new Set<string>();
    for (const part of parts) {
      const def = byId.get(part.id);
      if (!def) return "El contenido del sitio no tiene un formato válido.";
      if (seen.has(part.id)) return "El contenido del sitio no tiene un formato válido.";
      seen.add(part.id);
      if (def.required && part.visible === false) {
        return "El contenido del sitio no tiene un formato válido.";
      }
    }
    // El buscador va siempre antes que las habitaciones en «elegir».
    if (screen === "elegir") {
      const ids = parts.map((p) => p.id);
      const buscadorIdx = ids.indexOf("buscador");
      const categoriasIdx = ids.indexOf("categorias");
      if (buscadorIdx !== -1 && categoriasIdx !== -1 && buscadorIdx > categoriasIdx) {
        return "El contenido del sitio no tiene un formato válido.";
      }
    }
  }
  return null;
}

/**
 * Preserva `guestScreens` al reemplazar el contenido (aplicar una plantilla
 * o el primer arranque): si lo nuevo no lo trae, queda lo que ya había; si
 * lo nuevo lo trae (plantilla propia guardada con su estilo), manda lo nuevo.
 */
export function preserveGuestScreens<T extends Record<string, unknown>>(
  next: T,
  previous: unknown,
): T {
  if (next.guestScreens !== undefined) return next;
  if (!isRecord(previous) || previous.guestScreens === undefined) return next;
  return { ...next, guestScreens: previous.guestScreens };
}

// ===========================================================================
// Etapa 2: textos, foto y reordenamiento básico (sin posición libre)
// ===========================================================================

/**
 * Qué se puede personalizar por parte en la edición básica. El resto de las
 * partes no tiene título/botón/foto propios (p. ej. los bloques de Mi
 * estadía se editan en el Portal del huésped).
 */
/**
 * Partes que de verdad cambian de lugar en la web al moverlas (corrección del
 * PR #300): la portada va siempre arriba y el resumen siempre al costado; en
 * «elegir» el buscador siempre precede a las habitaciones, así que tampoco
 * hay nada movible ahí. Solo se ofrecen controles de mover para estas.
 */
export const GUEST_MOVABLE_PARTS: Record<GuestScreenId, string[]> = {
  elegir: [],
  datos: [],
  pago: ["resumen", "opciones", "acciones"],
  confirmacion: [],
  "mi-estadia": ["bloques", "compartir", "llegada", "wifi", "cuenta", "whatsapp"],
};

/** Nota para las partes fijas (sin flechas ni arrastre en el editor). */
/** Pantallas que ofrece el selector del editor (Reservar junta elegir+datos+pago, como en la web). */
export type GuestEditorScreen = "reservar" | "confirmacion" | "mi-estadia";

/** Pantallas de configuración detrás de cada pantalla del editor, en orden de recorrido. */
export const GUEST_EDITOR_SCREEN_MAP: Record<GuestEditorScreen, GuestScreenId[]> = {
  reservar: ["elegir", "datos", "pago"],
  confirmacion: ["confirmacion"],
  "mi-estadia": ["mi-estadia"],
};

export type GuestPartRow = { def: ResolvedGuestPart; config: GuestPartConfig };

/** Filas de una pantalla para el editor: definición resuelta + lo guardado por parte. */
export function guestPartRows(
  screens: GuestScreens["screens"] | undefined,
  screen: GuestScreenId,
): GuestPartRow[] {
  const stored = screens?.[screen]?.parts ?? [];
  return resolveGuestParts(screen, screens?.[screen]).map((def) => ({
    def,
    config: {
      id: def.id,
      visible: def.visible,
      ...(stored.find((p) => p.id === def.id) ?? {}),
    } as GuestPartConfig,
  }));
}

export const GUEST_FIXED_PART_NOTES: Partial<Record<GuestScreenId, Record<string, string>>> = {
  elegir: { hero: "Va siempre arriba", resumen: "Va siempre al costado" },
  confirmacion: { hero: "Va siempre arriba" },
  "mi-estadia": { hero: "Va siempre arriba" },
};

export const GUEST_PART_TEXT_TARGETS: Record<
  GuestScreenId,
  Record<string, { title?: boolean; button?: boolean; photo?: boolean }>
> = {
  elegir: {
    hero: { title: true, photo: true },
    buscador: { title: true, button: true },
    categorias: { title: true, button: true },
    resumen: { title: true },
  },
  datos: {
    formulario: { title: true, button: true },
  },
  pago: {
    resumen: { title: true },
    opciones: { title: true },
    // El botón de enviar vive en el formulario (datos): un solo lugar para su texto.
    acciones: { title: true },
  },
  confirmacion: {
    hero: { title: true, photo: true },
    resultado: { title: true },
  },
  "mi-estadia": {
    hero: { title: true, photo: true },
    bloques: {},
    compartir: { title: true },
    llegada: { title: true },
    wifi: { title: true },
    cuenta: { title: true },
    whatsapp: { button: true },
  },
};

function storedPart(
  screens: GuestScreens["screens"],
  screen: GuestScreenId,
  partId: string,
): GuestPartConfig | undefined {
  return screens?.[screen]?.parts?.find((p) => p.id === partId);
}

/**
 * Textos personalizados de una parte para el idioma pedido. Lo cargado en
 * español vale solo en español; en inglés se usa lo cargado en inglés y, si
 * no hay, el texto original (undefined = usar el de siempre). Vacío = no-op.
 */
export function guestPartText(
  screens: GuestScreens["screens"] | undefined,
  screen: GuestScreenId,
  partId: string,
  lang: "es" | "en",
): { title?: string; buttonLabel?: string } {
  const part = storedPart(screens, screen, partId);
  if (!part) return {};
  const title = (lang === "en" ? part.titleEn : part.title)?.trim();
  const buttonLabel = (lang === "en" ? part.buttonLabelEn : part.buttonLabel)?.trim();
  return {
    ...(title ? { title } : {}),
    ...(buttonLabel ? { buttonLabel } : {}),
  };
}

/** Posición CSS de la zona visible de la foto de portada. */
export const GUEST_PHOTO_OBJECT_POSITION: Record<GuestPhotoPosition, string> = {
  top: "center top",
  center: "center",
  bottom: "center bottom",
};

/**
 * Foto de una portada: la elegida en la edición básica (`photoUrl`), o la del
 * sitio si no se eligió ninguna; con su zona visible (arriba/centro/abajo).
 */
export function guestPartPhoto(
  screens: GuestScreens["screens"] | undefined,
  screen: GuestScreenId,
  partId: string,
  sitePhoto: string | null | undefined,
): { src: string | null; objectPosition: string } {
  const part = storedPart(screens, screen, partId);
  const chosen = part?.photoUrl?.trim();
  return {
    src: chosen || sitePhoto || null,
    objectPosition:
      GUEST_PHOTO_OBJECT_POSITION[part?.photoPosition ?? "center"] ?? "center",
  };
}

/** ¿El orden respeta la restricción buscador → habitaciones en «elegir»? */
export function guestOrderValid(screen: GuestScreenId, ids: readonly string[]): boolean {
  if (screen !== "elegir") return true;
  const buscadorIdx = ids.indexOf("buscador");
  const categoriasIdx = ids.indexOf("categorias");
  return buscadorIdx === -1 || categoriasIdx === -1 || buscadorIdx < categoriasIdx;
}

/**
 * Mueve una parte de `from` a `to` (índices del arreglo dado). Devuelve el
 * nuevo arreglo o null si el movimiento rompe la restricción de orden.
 */
export function moveGuestPart<T extends { id: string }>(
  screen: GuestScreenId,
  parts: readonly T[],
  from: number,
  to: number,
): T[] | null {
  if (from === to || from < 0 || to < 0 || from >= parts.length || to >= parts.length)
    return null;
  const next = [...parts];
  const [row] = next.splice(from, 1);
  next.splice(to, 0, row!);
  return guestOrderValid(screen, next.map((p) => p.id)) ? next : null;
}

function withGuestScreens<T extends Record<string, unknown>>(
  content: T,
  patch: (current: GuestScreens) => GuestScreens,
): T {
  const current = guestScreensOf(content) ?? { version: 1 as const };
  return { ...content, guestScreens: patch(current) };
}

/** Guarda las partes de una pantalla (orden, visibilidad, textos, foto). */
export function withGuestScreenParts<T extends Record<string, unknown>>(
  content: T,
  screen: GuestScreenId,
  parts: GuestPartConfig[],
): T {
  return withGuestScreens(content, (current) => ({
    ...current,
    version: 1,
    screens: {
      ...current.screens,
      [screen]: { ...(current.screens?.[screen] ?? {}), parts },
    },
  }));
}

/** «Volver al original» de una pantalla: borra solo sus partes guardadas. */
export function resetGuestScreen<T extends Record<string, unknown>>(
  content: T,
  screen: GuestScreenId,
): T {
  return withGuestScreens(content, (current) => {
    const screens = { ...(current.screens ?? {}) };
    delete screens[screen];
    const next: GuestScreens = { ...current, version: 1 };
    if (Object.keys(screens).length > 0) next.screens = screens;
    else delete next.screens;
    return next;
  });
}

/** Opciones generales de la edición básica (letra y bordes). */
export function withGuestOptions<T extends Record<string, unknown>>(
  content: T,
  options: GuestScreensOptions,
): T {
  return withGuestScreens(content, (current) => ({
    ...current,
    version: 1,
    options: { ...current.options, ...options },
  }));
}
