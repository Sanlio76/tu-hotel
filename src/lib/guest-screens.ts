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

export type GuestPartConfig = {
  id: string;
  /** Solo las opcionales pueden venir ocultas; en las obligatorias se ignora. */
  visible?: boolean;
  // --- Etapa 2 (previsto, sin uso todavía): textos y foto de la parte ---
  title?: string;
  buttonLabel?: string;
  photoUrl?: string | null;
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

/** Opciones globales de la edición básica (Etapa 2, previstas sin usar). */
export type GuestScreensOptions = {
  font?: "sans" | "serif";
  borders?: "rectos" | "redondeados";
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
    buttonLabel: z.string().max(80).optional(),
    photoUrl: z.string().max(2048).nullable().optional(),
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
        borders: z.enum(["rectos", "redondeados"]).optional(),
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
