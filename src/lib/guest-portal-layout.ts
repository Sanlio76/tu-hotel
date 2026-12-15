import { z } from "zod";

/**
 * Layout por bloques del portal «Mi estadía» (Paquete 26, paso M1).
 *
 * Cada hotel puede ordenar/ocultar bloques y sumar bloques propios, sin
 * tocar código. Se guarda en `hotels.settings.guest_portal_layout`
 * (JSON, validado acá y en el servidor con la migración 0132).
 *
 * Tipos fijos (`horarios`, `info`, `reglas`, `pin`, `checkin`, `agenda`)
 * reutilizan lo ya cargado en el portal; los nuevos (`texto`, `wifi`,
 * `enlace`, `telefonos`, `foto`, `pdf`) llevan sus datos en el bloque.
 */

const sinScripts = (s: string) => !/<\s*script|javascript\s*:/i.test(s);
const SIN_SCRIPTS_MSG = "no puede contener scripts";
const texto = (max: number) => z.string().max(max).refine(sinScripts, SIN_SCRIPTS_MSG);

const urlHttps = (msg: string) =>
  z
    .string()
    .max(2048)
    .refine((v) => v.startsWith("https://") && sinScripts(v), msg);

const urlEnlace = z
  .string()
  .max(2048)
  .refine(
    (v) =>
      sinScripts(v) &&
      (v.startsWith("https://") || v.startsWith("tel:") || v.startsWith("https://wa.me/")),
    "La dirección debe empezar con https://, tel: o https://wa.me/",
  );

const baseBlock = {
  id: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/, "El id debe ser minúsculas, números o guiones")
    .max(40),
  visible: z.boolean(),
  for_companions: z.boolean().default(true),
  title_es: z.string().max(120).default(""),
  title_en: z.string().max(120).optional(),
};

const bloqueFijo = <T extends string>(type: T) =>
  z
    .object({ ...baseBlock, type: z.literal(type) })
    .strict();

export const guestPortalBlockSchema = z.discriminatedUnion("type", [
  bloqueFijo("horarios"),
  bloqueFijo("info"),
  bloqueFijo("reglas"),
  bloqueFijo("pin"),
  bloqueFijo("checkin"),
  bloqueFijo("agenda"),
  z
    .object({
      ...baseBlock,
      type: z.literal("texto"),
      body_es: texto(4000),
      body_en: texto(4000).optional(),
    })
    .strict(),
  z
    .object({
      ...baseBlock,
      type: z.literal("wifi"),
      network: texto(120),
      password: texto(200),
    })
    .strict(),
  z
    .object({
      ...baseBlock,
      type: z.literal("enlace"),
      label_es: texto(120),
      label_en: texto(120).optional(),
      url: urlEnlace,
    })
    .strict(),
  z
    .object({
      ...baseBlock,
      type: z.literal("telefonos"),
      items: z
        .array(
          z
            .object({
              label_es: texto(120),
              label_en: texto(120).optional(),
              phone: z
                .string()
                .regex(/^\+?[0-9\s().-]{5,30}$/, "El teléfono debe ser dígitos, +, espacios o guiones"),
            })
            .strict(),
        )
        .min(1)
        .max(10),
    })
    .strict(),
  z
    .object({
      ...baseBlock,
      type: z.literal("foto"),
      url: urlHttps("La foto debe ser una dirección https://"),
      alt_es: texto(300).optional(),
      alt_en: texto(300).optional(),
    })
    .strict(),
  z
    .object({
      ...baseBlock,
      type: z.literal("pdf"),
      url: urlHttps("El PDF debe ser una dirección https://"),
      label_es: texto(120),
      label_en: texto(120).optional(),
      // Nombre y tamaño del archivo subido (M3): se muestran en el botón de
      // descarga. Opcionales para los bloques que solo pegan una dirección.
      name: texto(200).optional(),
      size: z.number().int().min(0).max(10 * 1024 * 1024).optional(),
    })
    .strict(),
]);

export const guestPortalLayoutSchema = z
  .object({
    v: z.literal(1),
    pages: z
      .array(
        z
          .object({
            id: z
              .string()
              .regex(/^[a-z0-9][a-z0-9-]*$/, "El id debe ser minúsculas, números o guiones")
              .max(40),
            name_es: texto(80),
            name_en: texto(80).optional(),
            blocks: z.array(guestPortalBlockSchema).max(30),
          })
          .strict(),
      )
      .min(1)
      .max(5),
  })
  .strict();

export type GuestPortalBlock = z.infer<typeof guestPortalBlockSchema>;
export type GuestPortalPageLayout = z.infer<typeof guestPortalLayoutSchema>["pages"][number];
export type GuestPortalLayout = z.infer<typeof guestPortalLayoutSchema>;

const FIXED_TITLES: Record<string, { es: string; en: string }> = {
  horarios: { es: "Horarios de ingreso y salida", en: "Check-in and check-out times" },
  pin: { es: "Código de cargo", en: "Room charge code" },
  checkin: { es: "Check-in", en: "Check-in" },
  reglas: { es: "Reglas del hotel", en: "House rules" },
  info: { es: "Información para huéspedes", en: "Guest information" },
  agenda: { es: "Actividades", en: "Activities" },
};

/**
 * Layout equivalente a la pantalla actual, en este orden: horarios, pin,
 * checkin, reglas, info, agenda (una sola página «Mi estadía»). Se genera en
 * memoria cuando el hotel todavía no guardó ninguno: mostrarlo no cambia
 * cómo se ve hoy salvo el orden de las secciones.
 */
export function defaultGuestPortalLayout(): GuestPortalLayout {
  const bloque = (type: keyof typeof FIXED_TITLES): GuestPortalBlock =>
    ({
      id: type,
      type,
      visible: true,
      for_companions: type === "pin" ? false : true,
      title_es: FIXED_TITLES[type].es,
      title_en: FIXED_TITLES[type].en,
    }) as GuestPortalBlock;

  return {
    v: 1,
    pages: [
      {
        id: "mi-estadia",
        name_es: "Mi estadía",
        name_en: "My stay",
        blocks: ["horarios", "pin", "checkin", "reglas", "info", "agenda"].map(bloque),
      },
    ],
  };
}

/**
 * Normaliza lo guardado: el PIN nunca se oculta (visible siempre) y su
 * `for_companions` es fijo en false; el `checkin` queda `for_companions: true`
 * (solo para el pase QR, ver el paso M6).
 */
export function normalizeGuestPortalLayout(layout: GuestPortalLayout): GuestPortalLayout {
  return {
    ...layout,
    pages: layout.pages.map((page) => ({
      ...page,
      blocks: page.blocks.map((block) => {
        if (block.type === "pin") return { ...block, visible: true, for_companions: false };
        if (block.type === "checkin") return { ...block, for_companions: true };
        return block;
      }),
    })),
  };
}

/**
 * Tolerancia para layouts reconstruidos en SQL (portal del acompañante):
 * la RPC 0133 devolvía `v` como texto `"1"` y claves opcionales en `null`
 * (`name_en`), lo que el esquema estricto rechazaba y hacía caer al layout
 * por defecto. Se quitan los `null` y se coercionan `"1"` → `1` antes de
 * validar; el resto sigue estricto (ante basura, layout por defecto).
 */
function sinNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sinNulls);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== null) out[k] = sinNulls(v);
    }
    return out;
  }
  return value;
}

/** Layout efectivo del portal: lo guardado (validado) o el de por defecto. */
export function resolveGuestPortalLayout(raw: unknown): GuestPortalLayout {
  const limpio = sinNulls(raw);
  const coerced =
    limpio !== null &&
    typeof limpio === "object" &&
    !Array.isArray(limpio) &&
    (limpio as { v?: unknown }).v === "1"
      ? { ...(limpio as Record<string, unknown>), v: 1 }
      : limpio;
  const parsed = guestPortalLayoutSchema.safeParse(coerced);
  return normalizeGuestPortalLayout(parsed.success ? parsed.data : defaultGuestPortalLayout());
}

/** Bloques visibles de una página, en el orden del layout. */
export function visibleBlocks(page: GuestPortalPageLayout): GuestPortalBlock[] {
  return page.blocks.filter((b) => b.visible);
}

/** Texto en el idioma pedido con fallback al otro (inglés opcional en el portal). */
export function pickLocalized(
  es: string | undefined | null,
  en: string | undefined | null,
  lang: "es" | "en",
): string | null {
  const esT = es?.trim() ? es : null;
  const enT = en?.trim() ? en : null;
  const picked = lang === "en" ? enT ?? esT : esT ?? enT;
  return picked && picked.trim() ? picked : null;
}

/** Tipos fijos del portal: no se borran en el editor (Paquete 26, M2). */
export const FIXED_GUEST_PORTAL_TYPES = [
  "horarios",
  "info",
  "reglas",
  "pin",
  "checkin",
  "agenda",
] as const;

export type GuestPortalBlockType = GuestPortalBlock["type"];

/** Un bloque es «nuevo» (borrable en el editor) si no es de tipo fijo. */
export function isDeletableGuestPortalBlock(block: GuestPortalBlock): boolean {
  return !(FIXED_GUEST_PORTAL_TYPES as readonly string[]).includes(block.type);
}

/** Mueve un bloque una posición (`-1` arriba, `1` abajo). Sin efecto en los extremos. */
export function moveGuestPortalBlock(
  blocks: GuestPortalBlock[],
  id: string,
  direction: -1 | 1,
): GuestPortalBlock[] {
  const index = blocks.findIndex((b) => b.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= blocks.length) return [...blocks];
  const next = [...blocks];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

/** Oculta/muestra un bloque; el PIN nunca se oculta (queda siempre visible). */
export function setGuestPortalBlockVisible(
  blocks: GuestPortalBlock[],
  id: string,
  visible: boolean,
): GuestPortalBlock[] {
  return blocks.map((b) => {
    if (b.id !== id) return b;
    if (b.type === "pin") return { ...b, visible: true };
    return { ...b, visible };
  }) as GuestPortalBlock[];
}

/** Borra un bloque nuevo; los fijos no se borran nunca. */
export function removeGuestPortalBlock(
  blocks: GuestPortalBlock[],
  id: string,
): GuestPortalBlock[] {
  const target = blocks.find((b) => b.id === id);
  if (!target || !isDeletableGuestPortalBlock(target)) return [...blocks];
  return blocks.filter((b) => b.id !== id);
}

/**
 * Operaciones de páginas múltiples del editor (Paquete 26, M4). La primera
 * página nunca se borra y el PIN existe una sola vez en todo el layout.
 */

/** Página nueva vacía (o null si ya hay 5, el máximo del esquema). */
export function addGuestPortalPage(
  pages: GuestPortalPageLayout[],
): GuestPortalPageLayout[] | null {
  if (pages.length >= 5) return null;
  const used = new Set(pages.map((p) => p.id));
  let n = 1;
  while (used.has(`pagina-${n}`)) n += 1;
  return [...pages, { id: `pagina-${n}`, name_es: "Nueva página", blocks: [] }];
}

/** Mueve una página una posición (`-1`/`1`) en el orden del layout. */
export function moveGuestPortalPage(
  pages: GuestPortalPageLayout[],
  id: string,
  direction: -1 | 1,
): GuestPortalPageLayout[] {
  const index = pages.findIndex((p) => p.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= pages.length) return [...pages];
  const next = [...pages];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

/**
 * Borra una página volcando sus bloques al final de la primera. Devuelve
 * null si no se puede: la primera nunca se borra, el volcado superaría los
 * 30 bloques de la primera página, o ambas páginas tienen bloque `pin`.
 */
export function deleteGuestPortalPage(
  pages: GuestPortalPageLayout[],
  id: string,
): GuestPortalPageLayout[] | null {
  const index = pages.findIndex((p) => p.id === id);
  if (index <= 0) return null;
  const first = pages[0];
  const source = pages[index];
  if (first.blocks.length + source.blocks.length > 30) return null;
  const firstHasPin = first.blocks.some((b) => b.type === "pin");
  const sourceHasPin = source.blocks.some((b) => b.type === "pin");
  if (firstHasPin && sourceHasPin) return null;
  const mergedFirst = { ...first, blocks: [...first.blocks, ...source.blocks] };
  return [mergedFirst, ...pages.filter((_, i) => i !== 0 && i !== index)];
}

/**
 * Mueve un bloque al final de otra página (sin efecto si no cabe o no existe).
 * Si el destino ya tiene un bloque con el mismo id (los ids se generaban por
 * página), el movido se renombra con el primer id libre de ese tipo.
 */
export function moveGuestPortalBlockToPage(
  pages: GuestPortalPageLayout[],
  blockId: string,
  targetPageId: string,
): GuestPortalPageLayout[] {
  const target = pages.find((p) => p.id === targetPageId);
  if (!target || target.blocks.length >= 30) return [...pages];
  const found = pages.flatMap((p) => p.blocks).find((b) => b.id === blockId);
  if (!found) return [...pages];
  const block = target.blocks.some((b) => b.id === blockId)
    ? { ...found, id: nextGuestPortalBlockId(target.blocks, found.type) }
    : found;
  return pages.map((page) => {
    if (page.id === targetPageId) return { ...page, blocks: [...page.blocks, block] };
    return { ...page, blocks: page.blocks.filter((b) => b.id !== blockId) };
  });
}

/** Primer id libre `tipo-n` para un bloque nuevo (p. ej. `texto-1`). */
export function nextGuestPortalBlockId(blocks: GuestPortalBlock[], type: string): string {
  const used = new Set(blocks.map((b) => b.id));
  let n = 1;
  while (used.has(`${type}-${n}`)) n += 1;
  return `${type}-${n}`;
}

export type NewGuestPortalBlockType = "texto" | "wifi" | "enlace" | "telefonos" | "foto" | "pdf";

/** Bloque nuevo con valores vacíos listos para completar en el editor. */
export function newGuestPortalBlock(type: NewGuestPortalBlockType, id: string): GuestPortalBlock {
  const base = { id, visible: true, for_companions: true, title_es: "" };
  switch (type) {
    case "texto":
      return { ...base, type, body_es: "" };
    case "wifi":
      return { ...base, type, network: "", password: "" };
    case "enlace":
      return { ...base, type, label_es: "", url: "https://" };
    case "telefonos":
      return { ...base, type, items: [{ label_es: "", phone: "" }] };
    case "foto":
      return { ...base, type, url: "https://", alt_es: "" };
    case "pdf":
      return { ...base, type, label_es: "", url: "https://" };
  }
}

/**
 * Aplica una plantilla sobre el diseño actual (Paquete 26, M5): gana el
 * layout de la plantilla (orden y bloques propios nuevos), pero se conserva
 * lo ya cargado que vive dentro de los bloques wifi y pdf —red/clave y
 * archivo— emparejando por orden entre los del mismo tipo. Los horarios,
 * reglas e información no se tocan porque su contenido vive en
 * Configuración, fuera del layout. Devuelve el layout ya normalizado.
 */
export function mergePortalTemplate(
  current: GuestPortalLayout,
  template: GuestPortalLayout,
): GuestPortalLayout {
  const actuales = current.pages.flatMap((p) => p.blocks);
  const wifis = actuales.filter((b) => b.type === "wifi");
  const pdfs = actuales.filter((b) => b.type === "pdf");
  let wifiIdx = 0;
  let pdfIdx = 0;

  const pages = template.pages.map((page) => ({
    ...page,
    blocks: page.blocks.map((block) => {
      if (block.type === "wifi") {
        const previo = wifis[wifiIdx++];
        return previo ? { ...block, network: previo.network, password: previo.password } : block;
      }
      if (block.type === "pdf") {
        const previo = pdfs[pdfIdx++];
        return previo && previo.url && previo.url !== "https://"
          ? { ...block, url: previo.url, name: previo.name, size: previo.size }
          : block;
      }
      return block;
    }),
  }));

  return normalizeGuestPortalLayout({ v: 1, pages });
}

/** Título del bloque en el idioma pedido (fallback al español), o null si no tiene. */
export function blockTitle(block: GuestPortalBlock, lang: "es" | "en"): string | null {
  return pickLocalized(block.title_es, block.title_en, lang);
}
