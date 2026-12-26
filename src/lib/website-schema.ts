import { z } from "zod";

import { guestScreensSchema } from "./guest-screens";

/**
 * Esquema del contenido del sitio en el límite del servidor.
 * Se valida al guardar/publicar y al leer la versión publicada: un JSON
 * malformado no debe romper la web ni inyectar CSS/atributos extraños.
 */

/** Valor de estilo/atributo: sin delimitadores para escapar CSS o HTML. */
const cssValue = z
  .string()
  .max(200)
  .refine((v) => !/[;{}<>]/.test(v), "Carácter no permitido");

const coordinate = z.number().finite().min(-100000).max(100000);
const positiveNumber = z.number().finite().min(0).max(100000);

const imageUrl = z
  .string()
  .max(2048)
  .refine((v) => /^(https?:\/\/|\/|data:image\/)/i.test(v), "URL no permitida");

const carouselImageSchema = z
  .object({
    url: imageUrl,
    alt: z.string().max(500).optional(),
  })
  .passthrough();

const pathPointSchema = z
  .object({
    x: coordinate,
    y: coordinate,
    c1x: coordinate.optional(),
    c1y: coordinate.optional(),
    c2x: coordinate.optional(),
    c2y: coordinate.optional(),
  })
  .passthrough();

const objectSchema = z
  .object({
    id: z.string().min(1).max(100),
    type: z.enum(["text", "image", "booking", "shape", "path", "carousel", "button", "video"]),
    x: coordinate,
    y: coordinate,
    w: positiveNumber,
    h: positiveNumber,
    text: z.string().max(20000).optional(),
    fontSize: z.number().finite().min(1).max(2000).optional(),
    color: cssValue.optional(),
    align: z.enum(["left", "center", "right"]).optional(),
    bold: z.boolean().optional(),
    fontFamily: cssValue.optional(),
    url: imageUrl.optional(),
    alt: z.string().max(500).optional(),
    fit: z.enum(["cover", "contain"]).optional(),
    images: z.array(carouselImageSchema).min(1).max(12).optional(),
    carouselStyle: z.enum(["fade", "slide", "thumbnails"]).optional(),
    shape: z.enum(["rect", "ellipse", "line"]).optional(),
    fill: cssValue.optional(),
    stroke: cssValue.optional(),
    strokeWidth: z.number().finite().min(0).max(200).optional(),
    radius: z.number().finite().min(0).max(10000).optional(),
    // Botón
    label: z.string().max(200).optional(),
    action: z.enum(["reserve", "whatsapp", "phone", "url", "page"]).optional(),
    variant: z.enum(["filled", "outline", "text"]).optional(),
    // El destino se valida según la acción al renderizar; acá solo se acota
    // tamaño y caracteres de control para no romper HTML ni inyectar URL raras.
    target: z
      .string()
      .max(2048)
      .refine((v) => !/[\r\n<>]/.test(v), "Carácter no permitido")
      .optional(),
    // Datos de path SVG: solo comandos, números y separadores.
    d: z
      .string()
      .max(50000)
      .regex(/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/)
      .optional(),
    baseW: positiveNumber.optional(),
    baseH: positiveNumber.optional(),
    closed: z.boolean().optional(),
    pts: z.array(pathPointSchema).max(500).optional(),
    // Enlace opcional de cualquier objeto (aditivo: el contenido viejo no lo trae).
    link: z
      .object({
        action: z.enum(["reserve", "whatsapp", "phone", "url", "page"]),
        target: z
          .string()
          .max(2048)
          .refine((v) => !/[\r\n<>]/.test(v), "Carácter no permitido")
          .optional(),
      })
      .passthrough()
      .optional(),
    locked: z.boolean().optional(),
    // Giro en grados sobre el centro (−180 a 180); ausente = sin giro.
    rotation: z.number().finite().min(-180).max(180).optional(),
    // Video (YouTube/Vimeo): solo el identificador ya extraído del enlace.
    videoId: z
      .string()
      .max(32)
      .regex(/^[A-Za-z0-9_-]*$/)
      .optional(),
    videoProvider: z.enum(["youtube", "vimeo"]).optional(),
    // Marcador de foto sin cargar (plantillas): recuadro tintado en el editor.
    placeholder: z.boolean().optional(),
    // Versión celular (aditivo: el contenido viejo no los trae)
    mobileHidden: z.boolean().optional(),
    mobileOrder: z.number().finite().int().min(-9999).max(9999).optional(),
    groupId: z.string().max(100).optional(),
    // Capas (Fase 2A): nombre a mano y oculto; ausentes = como siempre.
    name: z.string().trim().max(60).optional(),
    hidden: z.boolean().optional(),
  })
  .passthrough();

const canvasSchema = z
  .object({
    width: z.number().finite().int().min(400).max(10000),
    height: z.number().finite().int().min(400).max(20000),
    background: cssValue,
    objects: z.array(objectSchema).max(500),
  })
  .passthrough();

const pageSlug = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "Slug no válido");

const pageSchema = z
  .object({
    slug: pageSlug,
    title: z.string().min(1).max(120),
    canvas: canvasSchema,
    // Posición en la vista general del editor (aditivo: el contenido viejo no la trae).
    board: z
      .object({
        x: z.number().finite().min(-20000).max(20000),
        y: z.number().finite().min(-20000).max(20000),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const websiteContentSchema = z
  .object({
    theme: z
      .object({
        primary: cssValue,
        accent: cssValue,
        background: cssValue,
        text: cssValue,
        font: cssValue,
      })
      .passthrough(),
    siteType: z.enum(["single", "multi"]).optional(),
    // Encabezado del sitio público: si falta, se muestra (sitios existentes sin cambios).
    showHeader: z.boolean().optional(),
    canvas: canvasSchema,
    pages: z.array(pageSchema).min(1).max(20).optional(),
    // Menú de navegación opcional: orden y nombre visible de las páginas.
    nav: z
      .array(
        z
          .object({
            pageSlug,
            label: z.string().max(120).optional(),
          })
          .passthrough(),
      )
      .max(20)
      .optional(),
    // Pantallas del huésped por plantilla (Etapa 1): opcional; sin clave, como hoy.
    guestScreens: guestScreensSchema.optional(),
  })
  .passthrough();

/** Mensaje breve para el cliente (sin detalles internos del esquema). */
export function invalidDraftMessage(): string {
  return "El contenido del sitio no tiene un formato válido.";
}
