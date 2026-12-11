import type { CanvasObject } from "./website-model";

/**
 * Pila celular del sitio público: decide qué objetos se muestran en pantallas
 * chicas, en qué orden y qué textos quedan agrupados sobre su fondo.
 * Función pura (sin React) para poder probarla.
 */

export type MobileGroup =
  | { kind: "single"; object: CanvasObject }
  | { kind: "overlay"; background: CanvasObject; texts: CanvasObject[] };

function containsPointBox(inner: CanvasObject, outer: CanvasObject): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

function isBackgroundCandidate(obj: CanvasObject): boolean {
  return obj.type === "image" || obj.type === "shape";
}

/**
 * Formas decorativas solas se ocultan en celular por defecto (ensucian la
 * pila); se muestran si el usuario las activa con `mobileHidden: false`
 * explícito o con un `mobileOrder` manual. Las que contienen texto entran
 * como fondo de grupo y sí se muestran.
 */
function isDecorativeShapeAlone(obj: CanvasObject): boolean {
  return (
    obj.type === "shape" &&
    obj.mobileHidden !== false &&
    obj.mobileOrder === undefined
  );
}

export function buildMobileStack(objects: CanvasObject[]): MobileGroup[] {
  const indexed = objects.map((obj, index) => ({ obj, index }));
  const visible = indexed.filter(({ obj }) => obj.mobileHidden !== true);

  const backgrounds = visible.filter(({ obj }) => isBackgroundCandidate(obj));
  const texts = visible.filter(({ obj }) => obj.type === "text");

  // Cada texto contenido en un fondo se agrupa con el fondo más chico que lo contiene.
  const textsByBackground = new Map<string, CanvasObject[]>();
  const groupedTextIds = new Set<string>();
  for (const { obj: text } of texts) {
    const candidates = backgrounds
      .filter(({ obj: bg }) => containsPointBox(text, bg) && bg.id !== text.id)
      .sort((a, b) => a.obj.w * a.obj.h - b.obj.w * b.obj.h || a.index - b.index);
    const bg = candidates[0]?.obj;
    if (bg) {
      groupedTextIds.add(text.id);
      const list = textsByBackground.get(bg.id) ?? [];
      list.push(text);
      textsByBackground.set(bg.id, list);
    }
  }

  type Item = {
    group: MobileGroup;
    primary: CanvasObject;
    index: number;
  };
  const items: Item[] = [];

  for (const { obj, index } of visible) {
    if (groupedTextIds.has(obj.id)) continue;

    const groupTexts = textsByBackground.get(obj.id);
    if (groupTexts && groupTexts.length > 0) {
      items.push({
        group: { kind: "overlay", background: obj, texts: groupTexts },
        primary: obj,
        index,
      });
      continue;
    }

    if (isDecorativeShapeAlone(obj)) continue;

    items.push({ group: { kind: "single", object: obj }, primary: obj, index });
  }

  items.sort((a, b) => {
    const ao = a.primary.mobileOrder;
    const bo = b.primary.mobileOrder;
    if (ao !== undefined || bo !== undefined) {
      if (ao === undefined) return 1;
      if (bo === undefined) return -1;
      if (ao !== bo) return ao - bo;
    }
    return a.primary.y - b.primary.y || a.primary.x - b.primary.x || a.index - b.index;
  });

  return items.map((item) => item.group);
}
