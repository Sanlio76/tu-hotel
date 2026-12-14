import type { PageBoardPosition, WebsitePage } from "@/lib/website-model";

/**
 * Ubicación de las páginas en la vista general del editor (lienzo de páginas).
 * Lógica pura: no depende de React ni del servidor.
 */

/** Separación horizontal entre marcos en la fila automática, en px del lienzo. */
export const BOARD_GAP = 80;

/**
 * Posición efectiva de cada página: la guardada en `board` o, si falta, la que
 * le toca en una fila automática de izquierda a derecha con `BOARD_GAP` de
 * separación. La fila automática se arma después de la página más a la derecha
 * que ya tenga posición guardada, para no superponer marcos.
 */
export function boardPositions(pages: WebsitePage[]): Map<string, PageBoardPosition> {
  const positions = new Map<string, PageBoardPosition>();

  let cursor = 0;
  for (const page of pages) {
    if (!page.board) continue;
    positions.set(page.slug, { x: page.board.x, y: page.board.y });
    cursor = Math.max(cursor, page.board.x + page.canvas.width + BOARD_GAP);
  }

  for (const page of pages) {
    if (positions.has(page.slug)) continue;
    positions.set(page.slug, { x: cursor, y: 0 });
    cursor += page.canvas.width + BOARD_GAP;
  }

  return positions;
}

/**
 * Posición para una página nueva: a la derecha de la página que termina más a
 * la derecha, alineada con su borde superior.
 */
export function nextBoardPosition(pages: WebsitePage[]): PageBoardPosition {
  if (pages.length === 0) return { x: 0, y: 0 };
  const positions = boardPositions(pages);
  let best: PageBoardPosition = { x: 0, y: 0 };
  let right = -Infinity;
  for (const page of pages) {
    const pos = positions.get(page.slug)!;
    const end = pos.x + page.canvas.width;
    if (end > right) {
      right = end;
      best = { x: end + BOARD_GAP, y: pos.y };
    }
  }
  return best;
}

/** Rectángulo en px del lienzo de páginas. */
export type BoardRect = { x: number; y: number; w: number; h: number };

/** Rectángulo que ocupa cada página en la vista general. */
export function boardFrames(pages: WebsitePage[]): Map<string, BoardRect> {
  const positions = boardPositions(pages);
  const frames = new Map<string, BoardRect>();
  for (const page of pages) {
    const pos = positions.get(page.slug)!;
    frames.set(page.slug, { x: pos.x, y: pos.y, w: page.canvas.width, h: page.canvas.height });
  }
  return frames;
}

/** Zoom mínimo y máximo de la vista general (10 % a 100 %). */
export const BOARD_MIN_ZOOM = 0.1;
export const BOARD_MAX_ZOOM = 1;

export function clampBoardZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return BOARD_MIN_ZOOM;
  return Math.min(BOARD_MAX_ZOOM, Math.max(BOARD_MIN_ZOOM, zoom));
}

/**
 * Zoom y desplazamiento para que todas las páginas entren en el visor,
 * centradas y con un margen. `x`/`y` es dónde queda el origen del lienzo de
 * páginas dentro del visor (en px de pantalla).
 */
export function fitBoard(
  frames: BoardRect[],
  viewport: { w: number; h: number },
  padding = 48,
): { zoom: number; x: number; y: number } {
  if (frames.length === 0 || viewport.w <= 0 || viewport.h <= 0) {
    return { zoom: BOARD_MAX_ZOOM, x: padding, y: padding };
  }
  const minX = Math.min(...frames.map((f) => f.x));
  const minY = Math.min(...frames.map((f) => f.y));
  const maxX = Math.max(...frames.map((f) => f.x + f.w));
  const maxY = Math.max(...frames.map((f) => f.y + f.h));
  const availW = Math.max(1, viewport.w - padding * 2);
  const availH = Math.max(1, viewport.h - padding * 2);
  const zoom = clampBoardZoom(Math.min(availW / (maxX - minX), availH / (maxY - minY)));
  return {
    zoom,
    x: (viewport.w - (maxX - minX) * zoom) / 2 - minX * zoom,
    y: (viewport.h - (maxY - minY) * zoom) / 2 - minY * zoom,
  };
}

/**
 * Páginas cuyo marco se ve (aunque sea en parte) dentro del visor, con un
 * margen extra para que no aparezcan de golpe al mover el lienzo.
 */
export function visibleFrameSlugs(
  frames: Map<string, BoardRect>,
  view: { zoom: number; x: number; y: number },
  viewport: { w: number; h: number },
  margin = 200,
): Set<string> {
  const left = (-view.x - margin) / view.zoom;
  const top = (-view.y - margin) / view.zoom;
  const right = (viewport.w - view.x + margin) / view.zoom;
  const bottom = (viewport.h - view.y + margin) / view.zoom;
  const visible = new Set<string>();
  for (const [slug, f] of frames) {
    if (f.x < right && f.x + f.w > left && f.y < bottom && f.y + f.h > top) visible.add(slug);
  }
  return visible;
}

/** Devuelve las páginas con la posición de una de ellas cambiada (inmutable). */
export function movePageOnBoard(
  pages: WebsitePage[],
  slug: string,
  position: PageBoardPosition,
): WebsitePage[] {
  const clamp = (v: number) => Math.round(Math.min(20000, Math.max(-20000, v)));
  return pages.map((page) =>
    page.slug === slug ? { ...page, board: { x: clamp(position.x), y: clamp(position.y) } } : page,
  );
}

/** Punto en px del lienzo de páginas. */
export type BoardPoint = { x: number; y: number };

/**
 * Ruta en ángulo recto de una flecha de vínculo (Paquete 17, A3): sale del
 * costado del objeto que mira al destino, avanza en horizontal hasta la mitad
 * del espacio entre los dos, sube o baja y entra al borde del marco destino a
 * la altura del objeto (acotada al marco). Devuelve los vértices en orden.
 */
export function linkArrowPoints(source: BoardRect, target: BoardRect): BoardPoint[] {
  const sourceMidY = source.y + source.h / 2;
  const endY = Math.min(target.y + target.h - 24, Math.max(target.y + 24, sourceMidY));
  const goesRight = target.x + target.w / 2 >= source.x + source.w / 2;
  const startX = goesRight ? source.x + source.w : source.x;
  const endX = goesRight ? target.x : target.x + target.w;
  const midX = (startX + endX) / 2;
  if (Math.abs(endY - sourceMidY) < 0.5) {
    return [
      { x: startX, y: sourceMidY },
      { x: endX, y: endY },
    ];
  }
  return [
    { x: startX, y: sourceMidY },
    { x: midX, y: sourceMidY },
    { x: midX, y: endY },
    { x: endX, y: endY },
  ];
}

/** Página cuyo marco contiene el punto (la de más arriba si se superponen), o `null`. */
export function frameAtPoint(frames: Map<string, BoardRect>, point: BoardPoint): string | null {
  let found: string | null = null;
  for (const [slug, f] of frames) {
    if (point.x >= f.x && point.x <= f.x + f.w && point.y >= f.y && point.y <= f.y + f.h) found = slug;
  }
  return found;
}
