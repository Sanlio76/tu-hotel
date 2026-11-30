import type { CanvasObject, PathPoint } from "@/lib/website";

/** Redondeo a dos decimales para guardar coordenadas legibles en el SVG. */
export function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Construye el atributo `d` de un SVG a partir de puntos con manejadores bézier. */
export function pathFromPoints(points: PathPoint[], closed: boolean): string {
  if (points.length === 0) return "";
  let d = `M ${round(points[0].x)} ${round(points[0].y)}`;
  const n = points.length;
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const curved = a.c2x != null || a.c2y != null || b.c1x != null || b.c1y != null;
    if (curved) {
      d += ` C ${round(a.c2x ?? a.x)} ${round(a.c2y ?? a.y)} ${round(b.c1x ?? b.x)} ${round(b.c1y ?? b.y)} ${round(b.x)} ${round(b.y)}`;
    } else {
      d += ` L ${round(b.x)} ${round(b.y)}`;
    }
  }
  if (closed) d += " Z";
  return d;
}

/** Punto sobre el segmento a→b en el parámetro t (0..1), respetando los manejadores. */
export function pointOnSegment(
  a: PathPoint,
  b: PathPoint,
  t: number,
): { x: number; y: number } {
  const c1x = a.c2x ?? a.x;
  const c1y = a.c2y ?? a.y;
  const c2x = b.c1x ?? b.x;
  const c2y = b.c1y ?? b.y;
  const mt = 1 - t;
  return {
    x: mt * mt * mt * a.x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * b.x,
    y: mt * mt * mt * a.y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * b.y,
  };
}

/**
 * Divide el segmento a→b en el parámetro t (de Casteljau) y devuelve el nodo nuevo
 * más los extremos ajustados, de modo que el trazo conserve exactamente su forma.
 */
export function splitSegment(
  a: PathPoint,
  b: PathPoint,
  t: number,
): { mid: PathPoint; a2: PathPoint; b2: PathPoint } {
  const c1x = a.c2x ?? a.x;
  const c1y = a.c2y ?? a.y;
  const c2x = b.c1x ?? b.x;
  const c2y = b.c1y ?? b.y;
  const lerp = (p: number, q: number) => p + (q - p) * t;
  const q0 = { x: lerp(a.x, c1x), y: lerp(a.y, c1y) };
  const q1 = { x: lerp(c1x, c2x), y: lerp(c1y, c2y) };
  const q2 = { x: lerp(c2x, b.x), y: lerp(c2y, b.y) };
  const r0 = { x: lerp(q0.x, q1.x), y: lerp(q0.y, q1.y) };
  const r1 = { x: lerp(q1.x, q2.x), y: lerp(q1.y, q2.y) };
  const s = { x: lerp(r0.x, r1.x), y: lerp(r0.y, r1.y) };
  const curved = a.c2x != null || a.c2y != null || b.c1x != null || b.c1y != null;
  const mid: PathPoint = curved
    ? {
        x: round(s.x),
        y: round(s.y),
        c1x: round(r0.x),
        c1y: round(r0.y),
        c2x: round(r1.x),
        c2y: round(r1.y),
      }
    : { x: round(s.x), y: round(s.y) };
  const a2: PathPoint = curved ? { ...a, c2x: round(q0.x), c2y: round(q0.y) } : { ...a };
  const b2: PathPoint = curved ? { ...b, c1x: round(q2.x), c1y: round(q2.y) } : { ...b };
  return { mid, a2, b2 };
}

/** Un nodo es curva si tiene algún manejador. */
export function isCurveNode(pt: PathPoint): boolean {
  return pt.c1x != null || pt.c1y != null || pt.c2x != null || pt.c2y != null;
}

/** Escala entre el sistema local del trazo y su caja actual (por si se redimensionó). */
export function pathScale(obj: CanvasObject): { sx: number; sy: number } {
  const bw = obj.baseW ?? obj.w;
  const bh = obj.baseH ?? obj.h;
  return { sx: obj.w / Math.max(1, bw), sy: obj.h / Math.max(1, bh) };
}
