import { rotationOf, type CanvasObject } from "./website-model";

/** Ancho que ocupa el objeto girado, en unidades del lienzo. */
export function rotatedWidth(obj: CanvasObject): number {
  const rad = (rotationOf(obj) * Math.PI) / 180;
  return obj.w * Math.abs(Math.cos(rad)) + obj.h * Math.abs(Math.sin(rad));
}

/**
 * Giro en celular: se conserva si, girado, el objeto cabe en el ancho del
 * lienzo; si no cabe, se muestra sin girar (supuesto registrado, A-84).
 */
export function mobileRotation(obj: CanvasObject, canvasWidth: number): number {
  const rot = rotationOf(obj);
  if (rot === 0) return 0;
  return rotatedWidth(obj) <= canvasWidth ? rot : 0;
}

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
  const visible = indexed.filter(({ obj }) => obj.mobileHidden !== true && obj.hidden !== true);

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

// ------------------------------------------------------------------
// Panel «Orden en celular» del editor (Paquete 19, Fase D)

export type MobileOrderEntry = {
  /** Objeto principal de la fila (el fondo, si es un grupo). */
  object: CanvasObject;
  /** Textos que viajan con ese fondo en la pila celular. */
  texts: CanvasObject[];
  hidden: boolean;
};

/**
 * Filas del panel: primero lo que se ve en celular, en el orden de la pila;
 * después lo oculto (a mano o formas decorativas), para poder mostrarlo.
 */
export function mobileOrderEntries(objects: CanvasObject[]): MobileOrderEntry[] {
  const stack = buildMobileStack(objects);
  const shown = new Set<string>();
  const entries: MobileOrderEntry[] = stack.map((group) => {
    if (group.kind === "overlay") {
      shown.add(group.background.id);
      for (const text of group.texts) shown.add(text.id);
      return { object: group.background, texts: group.texts, hidden: false };
    }
    shown.add(group.object.id);
    return { object: group.object, texts: [], hidden: false };
  });
  for (const obj of objects) {
    // Los ocultos en Capas no van a la pila ni al panel: se manejan desde Capas.
    if (!shown.has(obj.id) && !obj.hidden) entries.push({ object: obj, texts: [], hidden: true });
  }
  return entries;
}

/** Mueve una fila visible de `from` a `to` (índices de la lista de visibles). */
export function moveInList<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * Fija el orden celular: cada id de la lista recibe `mobileOrder` según su
 * posición (de 10 en 10); el resto de los objetos no cambia.
 */
export function applyMobileOrder(objects: CanvasObject[], orderedIds: string[]): CanvasObject[] {
  const position = new Map(orderedIds.map((id, index) => [id, (index + 1) * 10]));
  return objects.map((obj) => {
    const order = position.get(obj.id);
    return order === undefined ? obj : { ...obj, mobileOrder: order };
  });
}

/**
 * Cambios para mostrar u ocultar un objeto solo en celular. Las formas se
 * muestran con `mobileHidden: false` explícito (por defecto van ocultas).
 */
export function mobileVisibilityPatch(obj: CanvasObject, visible: boolean): Partial<CanvasObject> {
  if (!visible) return { mobileHidden: true };
  return { mobileHidden: obj.type === "shape" ? false : undefined };
}
