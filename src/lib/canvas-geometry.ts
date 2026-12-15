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

/**
 * Recupera los puntos de un trazo guardado solo con `d` (sin `pts`), para
 * mostrar sus nodos en el editor sin tocar lo guardado.
 *
 * Soporta M, L, H, V, C, Q y Z absolutos y relativos (los formatos que emite
 * `pathFromPoints` y los exports simples). Devuelve `null` ante comandos no
 * soportados (arcos, S/T), subrutas múltiples o datos inválidos: en ese caso
 * el trazo se sigue mostrando igual, pero sin puntos editables.
 */
export function pointsFromPathData(d: string): { pts: PathPoint[]; closed: boolean } | null {
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  if (tokens.length === 0) return null;

  const isCommand = (t: string) => /^[A-Za-z]$/.test(t);
  let i = 0;
  let cmd = "";
  let started = false;
  let closed = false;
  const pts: PathPoint[] = [];
  let cur = { x: 0, y: 0 };
  let start = { x: 0, y: 0 };

  const num = (): number | null => {
    const t = tokens[i];
    if (t === undefined || isCommand(t)) return null;
    i += 1;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  const point = (rel: boolean): { x: number; y: number } | null => {
    const x = num();
    const y = num();
    if (x == null || y == null) return null;
    return rel ? { x: cur.x + x, y: cur.y + y } : { x, y };
  };
  const lineTo = (b: { x: number; y: number }) => {
    pts.push({ x: round(b.x), y: round(b.y) });
    cur = b;
  };
  const curveTo = (c1: { x: number; y: number }, c2: { x: number; y: number }, b: { x: number; y: number }) => {
    const prev = pts[pts.length - 1];
    if (!prev) return false;
    prev.c2x = round(c1.x);
    prev.c2y = round(c1.y);
    pts.push({ x: round(b.x), y: round(b.y), c1x: round(c2.x), c1y: round(c2.y) });
    cur = b;
    return true;
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (isCommand(tok)) {
      cmd = tok;
      i += 1;
      const up = cmd.toUpperCase();
      if (!"MLHVCQZ".includes(up)) return null;
      if (up === "Z") {
        if (!started) return null;
        closed = true;
        // El segmento explícito de vuelta al inicio ya lo dibuja el cierre del modelo.
        const last = pts[pts.length - 1];
        if (last && Math.abs(last.x - start.x) < 0.01 && Math.abs(last.y - start.y) < 0.01 && pts.length > 2) {
          pts.pop();
        }
        cur = start;
        cmd = "";
        continue;
      }
      if (up === "M") {
        if (started) return null; // segunda subruta: el modelo de puntos no la representa
        const p = point(cmd === "m");
        if (!p) return null;
        pts.push({ x: round(p.x), y: round(p.y) });
        cur = p;
        start = p;
        started = true;
        cmd = cmd === "m" ? "l" : "L"; // pares siguientes = lineto implícito
        continue;
      }
      if (!started) return null;
    } else if (!cmd) {
      return null;
    }

    const rel = cmd === cmd.toLowerCase();
    const up = cmd.toUpperCase();
    if (up === "L") {
      const p = point(rel);
      if (!p) return null;
      lineTo(p);
    } else if (up === "H") {
      const x = num();
      if (x == null) return null;
      lineTo({ x: rel ? cur.x + x : x, y: cur.y });
    } else if (up === "V") {
      const y = num();
      if (y == null) return null;
      lineTo({ x: cur.x, y: rel ? cur.y + y : y });
    } else if (up === "C") {
      const p1 = point(rel);
      const p2 = p1 ? point(rel) : null;
      const b = p2 ? point(rel) : null;
      if (!p1 || !p2 || !b || !curveTo(p1, p2, b)) return null;
    } else if (up === "Q") {
      const q = point(rel);
      const b = q ? point(rel) : null;
      const prev = pts[pts.length - 1];
      if (!q || !b || !prev) return null;
      // Cuadrática → cúbica: controles a 2/3 del camino hacia el control.
      const c1 = { x: prev.x + (2 / 3) * (q.x - prev.x), y: prev.y + (2 / 3) * (q.y - prev.y) };
      const c2 = { x: b.x + (2 / 3) * (q.x - b.x), y: b.y + (2 / 3) * (q.y - b.y) };
      if (!curveTo(c1, c2, b)) return null;
    } else {
      return null;
    }
  }

  return started && pts.length >= 2 ? { pts, closed } : null;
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
