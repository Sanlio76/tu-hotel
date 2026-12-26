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

/**
 * Marco de la selección: solo cuentan los elegibles; null si no hay ninguno.
 * Abarca de verdad a los objetos girados, con sus cuatro esquinas ya rotadas.
 */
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
    const rot = rotationOf(obj);
    const cx = obj.x + obj.w / 2;
    const cy = obj.y + obj.h / 2;
    const rad = (rot * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const esquinas: Array<[number, number]> = [
      [obj.x, obj.y],
      [obj.x + obj.w, obj.y],
      [obj.x, obj.y + obj.h],
      [obj.x + obj.w, obj.y + obj.h],
    ];
    for (const [px, py] of esquinas) {
      const dx = px - cx;
      const dy = py - cy;
      const rx = cx + dx * cos - dy * sin;
      const ry = cy + dx * sin + dy * cos;
      minX = Math.min(minX, rx);
      minY = Math.min(minY, ry);
      maxX = Math.max(maxX, rx);
      maxY = Math.max(maxY, ry);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

const MIN_SIZE = 24;

/**
 * Estira la selección del marco original al nuevo: cada objeto se mueve y
 * escala en proporción al marco y la letra acompaña con la media geométrica
 * de la escala. Cuando un objeto llega a 24 px o la letra a su límite, la
 * escala de **todo el conjunto se frena** ahí (sin deformar ni separar):
 * la escala uniforme se recorta al límite más exigente y las cajas no bajan
 * de 24 px. Con `scaleFont: false` (lados) la letra no cambia. Si el marco
 * no cambió, devuelve el mismo arreglo.
 */
export function scaleSelection(
  objects: CanvasObject[],
  ids: Iterable<string>,
  origFrame: SelectionFrame,
  newFrame: SelectionFrame,
  opts?: { scaleFont?: boolean },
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
  const elegibles = objects.filter((obj) => esElegible(obj, buscados));
  let sx = origFrame.w > 0 ? newFrame.w / origFrame.w : 1;
  let sy = origFrame.h > 0 ? newFrame.h / origFrame.h : 1;
  // Freno por tamaño mínimo: ninguna escala baja de lo que pide el más chico.
  if (elegibles.length > 0) {
    sx = Math.max(sx, Math.max(...elegibles.map((o) => MIN_SIZE / o.w)));
    sy = Math.max(sy, Math.max(...elegibles.map((o) => MIN_SIZE / o.h)));
  }
  let fontScale = Math.sqrt(Math.max(0, sx * sy));
  if (opts?.scaleFont !== false && elegibles.length > 0) {
    const conLetra = elegibles.filter((o) => o.fontSize !== undefined);
    if (conLetra.length > 0 && fontScale > 0) {
      const lo = Math.max(...conLetra.map((o) => FONT_MIN / (o.fontSize as number)));
      const hi = Math.min(...conLetra.map((o) => FONT_MAX / (o.fontSize as number)));
      const frenado = Math.min(Math.max(fontScale, lo), hi);
      if (frenado !== fontScale) {
        const k = frenado / fontScale;
        sx *= k;
        sy *= k;
        fontScale = frenado;
      }
    }
  }
  return objects.map((obj) => {
    if (!esElegible(obj, buscados)) return obj;
    const next: CanvasObject = {
      ...obj,
      x: newFrame.x + (obj.x - origFrame.x) * sx,
      y: newFrame.y + (obj.y - origFrame.y) * sy,
      w: Math.max(MIN_SIZE, obj.w * sx),
      h: Math.max(MIN_SIZE, obj.h * sy),
    };
    if (opts?.scaleFont !== false && obj.fontSize !== undefined) {
      next.fontSize = Math.max(FONT_MIN, Math.min(FONT_MAX, Math.round(obj.fontSize * fontScale)));
    }
    return next;
  });
}

/**
 * Distribuye dejando el mismo espacio entre objetos (no los centros a igual
 * distancia): los dos de las puntas no se mueven. Con menos de 3 elegibles
 * o si ya están repartidos, devuelve el mismo arreglo.
 */
export function distributeSelection(
  objects: CanvasObject[],
  ids: Iterable<string>,
  axis: "x" | "y",
): CanvasObject[] {
  const buscados = new Set(ids);
  const orden = objects
    .filter((o) => buscados.has(o.id) && !o.locked)
    .sort((a, b) => {
      const ca = axis === "x" ? a.x + a.w / 2 : a.y + a.h / 2;
      const cb = axis === "x" ? b.x + b.w / 2 : b.y + b.h / 2;
      return ca - cb;
    });
  if (orden.length < 3) return objects;
  const inicio = orden[0][axis];
  const fin = orden[orden.length - 1][axis] + orden[orden.length - 1][axis === "x" ? "w" : "h"];
  const sumaTamanos = orden.reduce((acc, o) => acc + o[axis === "x" ? "w" : "h"], 0);
  const hueco = (fin - inicio - sumaTamanos) / (orden.length - 1);
  const posiciones = new Map<string, number>();
  let cursor = inicio;
  orden.forEach((o, i) => {
    if (i > 0 && i < orden.length - 1) posiciones.set(o.id, Math.round(cursor));
    cursor += o[axis === "x" ? "w" : "h"] + hueco;
  });
  let cambio = false;
  const next = objects.map((obj) => {
    const pos = posiciones.get(obj.id);
    if (pos === undefined || pos === obj[axis]) return obj;
    cambio = true;
    return axis === "x" ? { ...obj, x: pos } : { ...obj, y: pos };
  });
  return cambio ? next : objects;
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
