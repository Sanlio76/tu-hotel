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
