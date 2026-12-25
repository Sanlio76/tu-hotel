/**
 * Modelo puro del contenido del sitio: tipos, constantes y helpers sin
 * dependencias de servidor. Lo importan tanto el render público (cliente) como
 * el editor y el acceso a datos (servidor). `website.ts` re-exporta todo esto
 * y agrega las funciones que hablan con Supabase.
 */

import type { GuestScreens } from "./guest-screens";
import { isValidPhotoUrl } from "./room-category";

export type Theme = {
  primary: string;
  accent: string;
  background: string;
  text: string;
  font: string;
};

export type ShapeKind = "rect" | "ellipse" | "line";

/** Foto de un carrusel: misma validación de URL que una imagen suelta. */
export type CarouselImage = {
  url: string;
  alt?: string;
};

/** Variantes visuales del carrusel. "fade" es la opción compatible con datos viejos. */
export type CarouselStyle = "fade" | "slide" | "thumbnails";

/** Acción de un botón del sitio. */
export type ButtonAction = "reserve" | "whatsapp" | "phone" | "url" | "page";

/**
 * Enlace de cualquier objeto del lienzo. Usa las mismas acciones que un botón
 * (`buttonHref`) y es opcional: los sitios guardados sin `link` siguen igual.
 */
export type SiteLink = {
  action: ButtonAction;
  target?: string;
};

/** Fila del menú de navegación editado en el panel de páginas. */
export type WebsiteNavItem = {
  pageSlug: string;
  /** Nombre visible en el menú; si falta se usa el título de la página. */
  label?: string;
};

/** Punto de un trazo libre, en coordenadas locales del objeto. */
export type PathPoint = {
  x: number;
  y: number;
  c1x?: number;
  c1y?: number;
  c2x?: number;
  c2y?: number;
};

export type CanvasObject = {
  id: string;
  type: "text" | "image" | "booking" | "shape" | "path" | "carousel" | "button" | "video";
  x: number;
  y: number;
  w: number;
  h: number;
  // texto
  text?: string;
  fontSize?: number;
  color?: string;
  align?: "left" | "center" | "right";
  bold?: boolean;
  fontFamily?: string;
  // imagen
  url?: string;
  alt?: string;
  /** Recorte de la imagen: «cover» (llenar, por defecto) o «contain» (entera). */
  fit?: "cover" | "contain";
  // carrusel
  images?: CarouselImage[];
  carouselStyle?: CarouselStyle;
  // forma
  shape?: ShapeKind;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  // trazo libre (pluma)
  d?: string;
  baseW?: number;
  baseH?: number;
  closed?: boolean;
  pts?: PathPoint[];
  // botón
  label?: string;
  action?: ButtonAction;
  target?: string;
  /** Aspecto del botón: lleno (por defecto), solo borde o solo texto. */
  variant?: "filled" | "outline" | "text";
  /** Enlace del objeto (texto, imagen, forma, carrusel o botón). Opcional. */
  link?: SiteLink;
  /** Bloqueado: no se puede arrastrar, redimensionar, alinear ni borrar desde el lienzo. */
  locked?: boolean;
  /** Versión celular: no mostrar este objeto en pantallas chicas. */
  mobileHidden?: boolean;
  /** Versión celular: orden manual en la pila (menor = primero). Si falta, orden automático por posición. */
  mobileOrder?: number;
  /** Grupo: los objetos con el mismo valor se seleccionan y mueven juntos. */
  groupId?: string;
  /** Nombre puesto a mano en Capas (Fase 2A); si falta, se deriva del contenido como siempre. */
  name?: string;
  /**
   * Oculto desde Capas (Fase 2A): no se dibuja en el lienzo ni en el sitio y
   * no cuenta para el alto, la pila celular, los enlaces ni los avisos de
   * publicación. Si falta, el objeto se ve como siempre.
   */
  hidden?: boolean;
  /**
   * Giro del objeto en grados (−180 a 180), sobre su centro.
   * Si falta o es 0, no gira: los objetos existentes no cambian.
   */
  rotation?: number;
  // video (YouTube/Vimeo): solo el identificador extraído del enlace pegado.
  videoId?: string;
  videoProvider?: "youtube" | "vimeo";
  /**
   * Marcador de foto sin cargar (plantillas de sitio): el editor lo dibuja
   * como recuadro tintado con el `alt` («qué foto va») en vez de una imagen.
   * Opcional y compatible hacia atrás: los objetos viejos no lo traen.
   */
  placeholder?: boolean;
};

/** Giro efectivo de un objeto (0 si falta o está fuera de rango). */
export function rotationOf(obj: { rotation?: number }): number {
  const r = obj.rotation;
  if (typeof r !== "number" || !Number.isFinite(r) || r === 0) return 0;
  return Math.max(-180, Math.min(180, r));
}

export type Canvas = {
  width: number;
  height: number;
  background: string;
  objects: CanvasObject[];
};

/** Tipo de sitio: una sola página que se recorre, o varias páginas con menú. */
export type SiteType = "single" | "multi";

/** Una página del sitio (solo en modo "multi"). */
export type WebsitePage = {
  slug: string;
  title: string;
  canvas: Canvas;
  /**
   * Posición del marco de la página en la vista general del editor (solo
   * editor; el sitio público lo ignora). Si falta, se ubica en fila automática.
   */
  board?: PageBoardPosition;
};

/** Posición de una página en la vista general del editor, en px del lienzo. */
export type PageBoardPosition = {
  x: number;
  y: number;
};

export type WebsiteContent = {
  theme: Theme;
  siteType?: SiteType;
  /**
   * Encabezado fijo del sitio público (nombre del hotel, menú, idioma y
   * botón Reservar). Si falta o es `true`, se muestra: los sitios existentes
   * no cambian. Si es `false`, solo se oculta en las páginas armadas en el
   * editor; las páginas del sistema lo muestran siempre.
   */
  showHeader?: boolean;
  canvas: Canvas;
  pages?: WebsitePage[];
  /**
   * Menú de navegación (solo en modo "multi"). Si falta, se muestran todas las
   * páginas en su orden con su título: los sitios viejos no cambian.
   */
  nav?: WebsiteNavItem[];
  /**
   * Estilo y partes de las pantallas del huésped (Reservar y Mi estadía).
   * Si falta, esas pantallas se ven como siempre (Etapa 1 plantillas).
   */
  guestScreens?: GuestScreens;
};

export const DEFAULT_THEME: Theme = {
  primary: "#134e48",
  accent: "#b98a2e",
  background: "#f8f4eb",
  text: "#22302c",
  font: "sans",
};

export const DEFAULT_CANVAS: Canvas = {
  width: 1000,
  height: 1600,
  background: "#f8f4eb",
  objects: [],
};

export const HOME_PAGE_SLUG = "inicio";

/** Ancho máximo del contenido de escritorio del lienzo (el fondo va a todo el ancho). */
export const SITE_DESKTOP_MAX_WIDTH = 1200;

/**
 * Línea del pie público del sitio: «{hotel} · © {año}». El aviso de datos
 * ficticios queda solo en el hotel demo (ahí los datos sí son inventados);
 * no depende de `APP_ENV` (que sigue controlando pagos y otros chequeos).
 */
export function hotelFooterLine(
  hotelName: string,
  year: number,
  slug: string,
  opts?: { vistaPrevia?: boolean },
): string {
  const parts = [hotelName, `© ${year}`];
  if (opts?.vistaPrevia) parts.push("vista previa");
  if (slug === "demo-giraldilla") parts.push("datos ficticios de demostración");
  return parts.join(" · ");
}

/** Ancho efectivo del contenido de escritorio: el del lienzo, acotado a 1200 px. */
export function desktopCanvasWidth(canvasWidth: number): number {
  return Math.min(SITE_DESKTOP_MAX_WIDTH, canvasWidth);
}

export type DesktopEdgeBleed = {
  /** Cuánto se extiende el objeto hacia la izquierda más allá del contenido acotado (px de pantalla). */
  leftPx: number;
  /** Cuánto se extiende hacia la derecha (px de pantalla). */
  rightPx: number;
};

/**
 * Extensión a los bordes de la ventana para un objeto del lienzo (solo
 * escritorio): una forma rectangular o imagen sin giro que toca un borde
 * del lienzo se extiende hasta el borde de la ventana de ese lado; si toca
 * los dos, de lado a lado. La posición y el alto no cambian.
 *
 * `containerWidth` es el ancho **medido** del contenedor en pantalla (sin la
 * barra de desplazamiento: nunca `100vw`), y el contenido acotado mide
 * `min(containerWidth, desktopCanvasWidth(canvasWidth))`. Con el contenedor
 * aún sin medir (0) o con giro, no hay extensión.
 */
export function desktopEdgeBleed(input: {
  canvasWidth: number;
  x: number;
  objectWidth: number;
  rotationDegrees?: number;
  containerWidth: number;
}): DesktopEdgeBleed {
  const none = { leftPx: 0, rightPx: 0 };
  if (input.rotationDegrees) return none;
  if (input.containerWidth <= 0 || input.canvasWidth <= 0) return none;
  const limited = Math.min(input.containerWidth, desktopCanvasWidth(input.canvasWidth));
  const side = Math.max(0, (input.containerWidth - limited) / 2);
  if (side <= 0) return none;
  const eps = 0.5;
  const touchesLeft = input.x <= eps;
  const touchesRight = input.x + input.objectWidth >= input.canvasWidth - eps;
  return {
    leftPx: touchesLeft ? side : 0,
    rightPx: touchesRight ? side : 0,
  };
}

/** ¿Se muestra el encabezado fijo en las páginas del hotel? Por defecto, sí. */
export function siteHeaderEnabled(content: WebsiteContent): boolean {
  return content.showHeader !== false;
}

/** Páginas efectivas del contenido: en "multi" usa `pages`; si no, una sola página. */
export function contentPages(content: WebsiteContent): WebsitePage[] {
  if (content.siteType === "multi" && content.pages && content.pages.length > 0) {
    return content.pages;
  }
  return [{ slug: HOME_PAGE_SLUG, title: "Inicio", canvas: content.canvas }];
}

/** Primera foto usable de la página de inicio (hero de las pantallas del huésped). */
export function homeCoverPhoto(content: WebsiteContent): string | null {
  const home = contentPages(content)[0];
  for (const obj of home?.canvas.objects ?? []) {
    if (obj.type === "image" && obj.url && isValidPhotoUrl(obj.url)) return obj.url;
    if (obj.type === "carousel") {
      const first = obj.images?.find((img) => isValidPhotoUrl(img.url));
      if (first) return first.url;
    }
  }
  return null;
}

/** Busca una página por slug; `undefined` si no existe. */
export function pageBySlug(content: WebsiteContent, slug: string): WebsitePage | undefined {
  return contentPages(content).find((page) => page.slug === slug);
}

/**
 * Filas efectivas del menú: las páginas configuradas (orden y nombre visible)
 * o, si el sitio no tiene menú guardado, todas las páginas en su orden.
 * Ignora filas que apunten a páginas eliminadas.
 */
export function navItems(content: WebsiteContent): Array<{
  slug: string;
  title: string;
  label: string;
}> {
  const pages = contentPages(content);
  const bySlug = new Map(pages.map((page) => [page.slug, page]));

  if (!content.nav || content.nav.length === 0) {
    return pages.map((page) => ({
      slug: page.slug,
      title: page.title,
      label: page.title,
    }));
  }

  const seen = new Set<string>();
  const rows: Array<{ slug: string; title: string; label: string }> = [];
  for (const item of content.nav) {
    const page = bySlug.get(item.pageSlug);
    if (!page || seen.has(page.slug)) continue;
    seen.add(page.slug);
    rows.push({
      slug: page.slug,
      title: page.title,
      label: item.label?.trim() || page.title,
    });
  }
  return rows;
}
