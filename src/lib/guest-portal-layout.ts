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
    })
    .strict(),
  z
    .object({
      ...baseBlock,
      type: z.literal("pdf"),
      url: urlHttps("El PDF debe ser una dirección https://"),
      label_es: texto(120),
      label_en: texto(120).optional(),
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

/** Layout efectivo del portal: lo guardado (validado) o el de por defecto. */
export function resolveGuestPortalLayout(raw: unknown): GuestPortalLayout {
  const parsed = guestPortalLayoutSchema.safeParse(raw);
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

/** Título del bloque en el idioma pedido (fallback al español), o null si no tiene. */
export function blockTitle(block: GuestPortalBlock, lang: "es" | "en"): string | null {
  return pickLocalized(block.title_es, block.title_en, lang);
}
