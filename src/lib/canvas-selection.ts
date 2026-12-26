import { rotationOf, type CanvasObject } from "./website-model";

/**
 * Selección múltiple en el lienzo (Fase 2B): marco común y transformaciones
 * de varios objetos a la vez (estirar y girar). Solo participan los objetos
 * elegibles: seleccionados, no bloqueados y no ocultos — los bloqueados u
 * ocultos de un grupo tampoco agrandan el marco. Todo se calcula desde el
 * estado original del gesto (sin acumular redondeos): volver al tamaño o al
 * giro inicial devuelve los valores originales exactos.
 */

export type SelectionFrame = { x: number; y: number; w: number; h: number };

/** Mínimo y máximo actuales de la letra (mismo mínimo del panel y máximo del esquema). */
export const FONT_MIN = 8;
export const FONT_MAX = 2000;

function esElegible(obj: CanvasObject, ids: ReadonlySet<string>): boolean {
  return ids.has(obj.id) && !obj.locked && !obj.hidden;
}

/** Marco de la selección: solo cuentan los elegibles; null si no hay ninguno. */
export function selectionFrame(
  objects: CanvasObject[],
  ids: Iterable<string>,
): SelectionFrame | null {
  const buscados = new Set(ids);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const obj of objects) {
    if (!esElegible(obj, buscados)) continue;
    minX = Math.min(minX, obj.x);
    minY = Math.min(minY, obj.y);
    maxX = Math.max(maxX, obj.x + obj.w);
    maxY = Math.max(maxY, obj.y + obj.h);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

const MIN_SIZE = 24;

/**
 * Estira la selección del marco original al nuevo: cada objeto se mueve y
 * escala en proporción al marco, la letra acompaña con la media geométrica
 * de la escala (respetando el mínimo y el máximo actuales) y ningún objeto
 * baja de 24 px. Si el marco no cambió, devuelve el mismo arreglo.
 */
export function scaleSelection(
  objects: CanvasObject[],
  ids: Iterable<string>,
  origFrame: SelectionFrame,
  newFrame: SelectionFrame,
): CanvasObject[] {
  if (
    newFrame.x === origFrame.x &&
    newFrame.y === origFrame.y &&
    newFrame.w === origFrame.w &&
    newFrame.h === origFrame.h
  ) {
    return objects;
  }
  const buscados = new Set(ids);
  const sx = origFrame.w > 0 ? newFrame.w / origFrame.w : 1;
  const sy = origFrame.h > 0 ? newFrame.h / origFrame.h : 1;
  const fontScale = Math.sqrt(Math.max(0, sx * sy));
  return objects.map((obj) => {
    if (!esElegible(obj, buscados)) return obj;
    const next: CanvasObject = {
      ...obj,
      x: newFrame.x + (obj.x - origFrame.x) * sx,
      y: newFrame.y + (obj.y - origFrame.y) * sy,
      w: Math.max(MIN_SIZE, obj.w * sx),
      h: Math.max(MIN_SIZE, obj.h * sy),
    };
    if (obj.fontSize !== undefined) {
      next.fontSize = Math.max(FONT_MIN, Math.min(FONT_MAX, Math.round(obj.fontSize * fontScale)));
    }
    return next;
  });
}

/**
 * Gira la selección alrededor del centro dado: cada objeto rota su centro en
 * el plano y suma el ángulo a su giro propio. Con ángulo 0 devuelve lo mismo.
 */
export function rotateSelection(
  objects: CanvasObject[],
  ids: Iterable<string>,
  center: { x: number; y: number },
  deltaDeg: number,
): CanvasObject[] {
  if (deltaDeg === 0) return objects;
  const buscados = new Set(ids);
  const rad = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return objects.map((obj) => {
    if (!esElegible(obj, buscados)) return obj;
    const cx = obj.x + obj.w / 2;
    const cy = obj.y + obj.h / 2;
    const dx = cx - center.x;
    const dy = cy - center.y;
    const rotation = (((rotationOf(obj) + deltaDeg + 540) % 360) - 180);
    return {
      ...obj,
      x: center.x + dx * cos - dy * sin - obj.w / 2,
      y: center.y + dx * sin + dy * cos - obj.h / 2,
      rotation,
    };
  });
}
