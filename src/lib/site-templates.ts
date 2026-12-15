import type { Theme, WebsiteContent } from "@/lib/website";

import { PLANTILLAS } from "../plantillas-sitio/index";

export type SiteTemplate = {
  id: string;
  name: string;
  description: string;
  /** Categoría para agrupar en el selector (ej. «Clásica», «Minimalista»). */
  category: string;
  theme: Theme;
  canvas: WebsiteContent["canvas"];
};

/**
 * Cargador de plantillas de sitio: cada plantilla es una carpeta
 * `src/plantillas-sitio/<id>/plantilla.json` (más su `LEEME.md` opcional) y
 * este módulo solo importa el índice generado (`plantilla:indice`).
 * Para agregar una, ver `src/plantillas-sitio/LEEME.md`.
 *
 * Referencias de composición de las plantillas actuales (no se copian textos,
 * marcas ni fotos): Vesper Hotel (mucho aire y copia breve), Hotel d'Angleterre
 * (CTAs de reserva visibles y relato por secciones) y HotelTechReport (hero,
 * habitaciones, amenities, galería y contacto). Las fotos son **marcadores**
 * (`placeholder: true` con el `alt` indicando qué foto va): el hotel las
 * reemplaza por imágenes propias desde el editor.
 */
export const SITE_TEMPLATES: SiteTemplate[] = PLANTILLAS as unknown as SiteTemplate[];
