import type { CarouselStyle } from "@/lib/website";

/**
 * Opciones de estilo del carrusel, seguras para componentes cliente.
 * Los tipos viven en `website.ts`; este módulo no importa nada de servidor.
 */
export const CAROUSEL_STYLES: ReadonlyArray<{
  value: CarouselStyle;
  label: string;
}> = [
  { value: "fade", label: "Fundido" },
  { value: "slide", label: "Deslizamiento" },
  { value: "thumbnails", label: "Miniaturas" },
];

export function carouselStyleLabel(style: CarouselStyle | undefined): string {
  return CAROUSEL_STYLES.find((item) => item.value === style)?.label ?? CAROUSEL_STYLES[0].label;
}
