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

export type ScaleMode = "corners" | "x" | "y";

/**
 * Estira la selección del marco original al nuevo, con **un solo** cálculo de
 * freno (corrección 2A): en las esquinas hay una sola escala para los dos
 * ejes y frena el límite más exigente; en los lados frena solo el eje que se
 * estira. Una medida que ya era menor a 24 px no frena ni sube a 24: escala
 * con el resto, con un mínimo de 1 px. El borde opuesto queda fijo también
 * cuando frena. Con `scaleFont: false` (lados) la letra no cambia. Si el
 * marco no cambió, devuelve el mismo arreglo.
 */
export function scaleSelection(
  objects: CanvasObject[],
  ids: Iterable<string>,
  origFrame: SelectionFrame,
  newFrame: SelectionFrame,
  opts?: { scaleFont?: boolean; mode?: ScaleMode; handle?: string; alt?: boolean },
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
  const sx0 = origFrame.w > 0 ? newFrame.w / origFrame.w : 1;
  const sy0 = origFrame.h > 0 ? newFrame.h / origFrame.h : 1;
  const scaleFont = opts?.scaleFont !== false;
  const modo: ScaleMode =
    opts?.mode ?? (sx0 !== 1 && sy0 !== 1 ? "corners" : sx0 !== 1 ? "x" : sy0 !== 1 ? "y" : "corners");
  const handle = opts?.handle ?? "";
  const alt = opts?.alt === true;

  const frenoMin = (valores: number[]): number => {
    let lo = 0;
    for (const v of valores) {
      if (v >= MIN_SIZE) lo = Math.max(lo, MIN_SIZE / v);
      lo = Math.max(lo, 1 / v);
    }
    return lo;
  };
  const frenoLetra = (): { lo: number; hi: number } => {
    const conLetra = elegibles.filter((o) => o.fontSize !== undefined);
    if (!scaleFont || conLetra.length === 0) return { lo: 0, hi: Infinity };
    return {
      lo: Math.max(...conLetra.map((o) => FONT_MIN / (o.fontSize as number))),
      hi: Math.min(...conLetra.map((o) => FONT_MAX / (o.fontSize as number))),
    };
  };

  let sx = sx0;
  let sy = sy0;
  let effX = newFrame.x;
  let effY = newFrame.y;
  let effW = newFrame.w;
  let effH = newFrame.h;

  if (modo === "corners") {
    const s0 = sx0;
    const { lo: loLetra, hi: hiLetra } = frenoLetra();
    const lo = Math.max(
      frenoMin(elegibles.flatMap((o) => [o.w, o.h])),
      loLetra,
    );
    const s = Math.min(Math.max(s0, lo), hiLetra);
    sx = s;
    sy = s;
    effW = origFrame.w * s;
    effH = origFrame.h * s;
    if (alt) {
      effX = origFrame.x + origFrame.w / 2 - effW / 2;
      effY = origFrame.y + origFrame.h / 2 - effH / 2;
    } else {
      if (handle.includes("w")) effX = origFrame.x + origFrame.w - effW;
      if (handle.startsWith("n")) effY = origFrame.y + origFrame.h - effH;
    }
  } else if (modo === "x") {
    const lo = frenoMin(elegibles.map((o) => o.w));
    sx = Math.max(sx0, lo);
    effW = origFrame.w * sx;
    if (alt) effX = origFrame.x + origFrame.w / 2 - effW / 2;
    else if (handle.includes("w")) effX = origFrame.x + origFrame.w - effW;
  } else {
    const lo = frenoMin(elegibles.map((o) => o.h));
    sy = Math.max(sy0, lo);
    effH = origFrame.h * sy;
    if (alt) effY = origFrame.y + origFrame.h / 2 - effH / 2;
    else if (handle.startsWith("n")) effY = origFrame.y + origFrame.h - effH;
  }

  const fontScale = Math.sqrt(Math.max(0, sx * sy));
  return objects.map((obj) => {
    if (!esElegible(obj, buscados)) return obj;
    const next: CanvasObject = {
      ...obj,
      x: effX + (obj.x - origFrame.x) * sx,
      y: effY + (obj.y - origFrame.y) * sy,
      w: obj.w * sx,
      h: obj.h * sy,
    };
    if (scaleFont && obj.fontSize !== undefined) {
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
    .filter((o) => buscados.has(o.id) && !o.locked && !o.hidden)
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
