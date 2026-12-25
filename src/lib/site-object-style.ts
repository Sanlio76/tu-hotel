/**
 * Estilos de objetos del sitio que comparten el editor y el sitio público
 * (Paquete 19, Fase B): estilos de texto, recorte y esquinas de imágenes,
 * aspecto de botones y control de descripciones antes de publicar.
 */
import { contentPages, type CanvasObject, type WebsiteContent } from "./website-model";

// ---------------------------------------------------------------- Texto

export type TextStyleId = "title" | "subtitle" | "paragraph" | "detail";

/** Estilos de texto a un toque. Toman la fuente y los colores del tema. */
export const TEXT_STYLES: ReadonlyArray<{
  id: TextStyleId;
  label: string;
  fontSize: number;
  bold: boolean;
}> = [
  { id: "title", label: "Título", fontSize: 48, bold: true },
  { id: "subtitle", label: "Subtítulo", fontSize: 28, bold: true },
  { id: "paragraph", label: "Párrafo", fontSize: 18, bold: false },
  { id: "detail", label: "Detalle", fontSize: 13, bold: false },
];

/** Cambios que aplica un estilo de texto (tamaño y negrita). */
export function textStylePatch(id: TextStyleId): Pick<CanvasObject, "fontSize" | "bold"> {
  const style = TEXT_STYLES.find((s) => s.id === id) ?? TEXT_STYLES[2];
  return { fontSize: style.fontSize, bold: style.bold };
}

/** Estilo que coincide con el texto, o `null` si tiene tamaño o negrita a mano. */
export function activeTextStyle(obj: Pick<CanvasObject, "fontSize" | "bold">): TextStyleId | null {
  const size = obj.fontSize ?? 24;
  const bold = obj.bold === true;
  return TEXT_STYLES.find((s) => s.fontSize === size && s.bold === bold)?.id ?? null;
}

// ---------------------------------------------------------------- Imagen

export type ImageFit = "cover" | "contain";

/** Recorte de una imagen: «Llenar» (recorta) por defecto, «Entera» (sin recortar). */
export function imageFit(obj: Pick<CanvasObject, "fit">): ImageFit {
  return obj.fit === "contain" ? "contain" : "cover";
}

export type ImageCorner = "square" | "soft" | "round";

/** Esquinas de imagen a un toque (radio en px del lienzo). */
export const IMAGE_CORNERS: ReadonlyArray<{ id: ImageCorner; label: string; radius: number }> = [
  { id: "square", label: "Rectas", radius: 0 },
  { id: "soft", label: "Suaves", radius: 12 },
  { id: "round", label: "Redondas", radius: 32 },
];

/** Opción de esquinas que corresponde al radio (sin radio = rectas). */
export function imageCorner(radius: number | undefined): ImageCorner | null {
  const value = radius ?? 0;
  return IMAGE_CORNERS.find((c) => c.radius === value)?.id ?? null;
}

export type MissingAlt = {
  pageIndex: number;
  pageTitle: string;
  /** Objeto que hay que completar (la imagen o el carrusel). */
  id: string;
  /** Solo en carruseles: posición de la foto sin descripción. */
  imageIndex?: number;
};

/**
 * Fotos sin descripción: no se puede publicar hasta completarlas (D-184).
 * Cuenta cada imagen con foto y cada foto de carrusel con dirección.
 */
export function imagesMissingAlt(content: WebsiteContent): MissingAlt[] {
  const missing: MissingAlt[] = [];
  contentPages(content).forEach((page, pageIndex) => {
    for (const obj of page.canvas.objects) {
      if (obj.hidden) continue;
      if (obj.type === "image" && obj.url && !obj.alt?.trim()) {
        missing.push({ pageIndex, pageTitle: page.title, id: obj.id });
      }
      if (obj.type === "carousel") {
        (obj.images ?? []).forEach((image, imageIndex) => {
          if (image.url?.trim() && !image.alt?.trim()) {
            missing.push({ pageIndex, pageTitle: page.title, id: obj.id, imageIndex });
          }
        });
      }
    }
  });
  return missing;
}

/** Radio con que se guarda una opción de esquinas: «Rectas» guarda 0 (D-184). */
export function cornerRadius(id: ImageCorner): number {
  return IMAGE_CORNERS.find((c) => c.id === id)?.radius ?? 0;
}

/** Radio de un botón: los viejos sin valor guardado usan 10 px (D-184). */
export const DEFAULT_BUTTON_RADIUS = 10;

export function buttonRadius(obj: Pick<CanvasObject, "radius">): number {
  return obj.radius ?? DEFAULT_BUTTON_RADIUS;
}

/** Mensaje para el usuario cuando faltan descripciones. */
export function missingAltMessage(count: number): string {
  return count === 1
    ? "Falta la descripción de 1 imagen: escribila en «Descripción» antes de publicar."
    : `Falta la descripción de ${count} imágenes: escribilas en «Descripción» antes de publicar.`;
}

// ---------------------------------------------------------------- Botón

export type ButtonVariant = "filled" | "outline" | "text";

export const BUTTON_VARIANTS: ReadonlyArray<{ id: ButtonVariant; label: string }> = [
  { id: "filled", label: "Lleno" },
  { id: "outline", label: "Borde" },
  { id: "text", label: "Texto" },
];

/**
 * Colores de un botón según su aspecto. «Lleno» usa el fondo (o el color
 * principal del tema); «Borde» y «Texto» quedan transparentes y usan ese color
 * para la letra.
 */
export function buttonPaint(
  obj: Pick<CanvasObject, "variant" | "fill" | "color">,
  primary: string,
): { background: string; color: string; border: string; textDecoration: string } {
  const main = obj.fill && obj.fill !== "none" ? obj.fill : primary;
  if (obj.variant === "outline") {
    return { background: "transparent", color: main, border: `2px solid ${main}`, textDecoration: "none" };
  }
  if (obj.variant === "text") {
    return { background: "transparent", color: main, border: "none", textDecoration: "underline" };
  }
  return { background: main, color: obj.color || "#ffffff", border: "none", textDecoration: "none" };
}
