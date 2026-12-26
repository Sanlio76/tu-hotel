import type { CanvasObject } from "./website-model";

/**
 * Lógica pura del panel Capas (Fase 2A): nombre visible de cada objeto,
 * bloques de grupo (abierto/cerrado solo en la vista), reordenar por
 * botones, teclado o arrastrando y mostrar/ocultar. El orden del arreglo
 * de objetos es el de dibujo (de atrás hacia adelante); el panel lo muestra
 * al revés, empezando por lo que queda encima de todo.
 *
 * Mover una capa o un grupo cambia **solo** esa capa o ese grupo: el resto
 * conserva su orden relativo exacto, incluidos los grupos que no estaban
 * contiguos (no se reacomodan). Abrir el editor nunca reordena un sitio que
 * ya existía: acá nadie toca el arreglo al cargar.
 */

/** Nombre visible en Capas: manda el puesto a mano; si falta, el de siempre según el tipo. */
export function objectDisplayName(obj: CanvasObject): string {
  const puesto = obj.name?.trim();
  if (puesto) return puesto;
  if (obj.type === "text") return (obj.text ?? "").split("\n")[0].trim() || "Texto";
  if (obj.type === "image") return obj.alt?.trim() || "Imagen";
  if (obj.type === "carousel") return `Carrusel · ${obj.images?.length ?? 0} fotos`;
  if (obj.type === "button") return `Botón · ${obj.label?.trim() || "Reservar"}`;
  if (obj.type === "shape") {
    return obj.shape === "ellipse" ? "Elipse" : obj.shape === "line" ? "Línea" : "Rectángulo";
  }
  if (obj.type === "path") return "Trazo libre";
  if (obj.type === "video") return obj.alt?.trim() || "Video";
  return "Widget de reservas";
}

/** Objetos que participan de la página: los ocultos en Capas quedan fuera de todo cálculo y dibujo. */
export function visibleCanvasObjects(objects: CanvasObject[]): CanvasObject[] {
  return objects.filter((obj) => !obj.hidden);
}

export type LayerBlock =
  | { kind: "single"; object: CanvasObject }
  | { kind: "group"; groupId: string; objects: CanvasObject[] };

/** Clave estable de un bloque para arrastrar y reordenar (un grupo se mueve entero). */
export function layerBlockKey(block: LayerBlock): string {
  return block.kind === "group" ? `grupo:${block.groupId}` : block.object.id;
}

type BlockRef = {
  /** Clave de bloque normalizada (`grupo:<id>` o el id del objeto). */
  key: string;
  ids: string[];
  groupId?: string;
  /** Id del miembro de encima (el último en el arreglo). */
  topmostId: string;
};

/** Resuelve una clave (id de objeto, id de miembro o `grupo:<id>`) a su bloque. */
function resolveBlock(objects: CanvasObject[], key: string): BlockRef | null {
  if (key.startsWith("grupo:")) {
    const groupId = key.slice("grupo:".length);
    const members = objects.filter((o) => o.groupId === groupId);
    if (members.length === 0) return null;
    return { key, ids: members.map((o) => o.id), groupId, topmostId: members[members.length - 1].id };
  }
  const obj = objects.find((o) => o.id === key);
  if (!obj) return null;
  if (!obj.groupId) return { key: obj.id, ids: [obj.id], topmostId: obj.id };
  const members = objects.filter((o) => o.groupId === obj.groupId);
  return {
    key: `grupo:${obj.groupId}`,
    ids: members.map((o) => o.id),
    groupId: obj.groupId,
    topmostId: members[members.length - 1].id,
  };
}

/** Bloques de atrás hacia adelante (orden del arreglo). Un grupo ocupa el lugar de su miembro de encima. */
function blocksBackToFront(objects: CanvasObject[]): LayerBlock[] {
  const porGrupo = new Map<string, CanvasObject[]>();
  const ultimoIndice = new Map<string, number>();
  objects.forEach((obj, index) => {
    if (!obj.groupId) return;
    const lista = porGrupo.get(obj.groupId) ?? [];
    lista.push(obj);
    porGrupo.set(obj.groupId, lista);
    ultimoIndice.set(obj.groupId, index);
  });
  const blocks: LayerBlock[] = [];
  objects.forEach((obj, index) => {
    if (obj.groupId) {
      if (ultimoIndice.get(obj.groupId) === index) {
        blocks.push({ kind: "group", groupId: obj.groupId, objects: porGrupo.get(obj.groupId) ?? [] });
      }
    } else {
      blocks.push({ kind: "single", object: obj });
    }
  });
  return blocks;
}

/**
 * Bloques como los muestra el panel: lo de encima primero. Dentro de un
 * grupo abierto, el de encima de cada objeto también va primero.
 */
export function layerBlocks(objects: CanvasObject[]): LayerBlock[] {
  return blocksBackToFront(objects)
    .reverse()
    .map((block) =>
      block.kind === "group" ? { ...block, objects: [...block.objects].reverse() } : block,
    );
}

/** Bloques en orden de pantalla (de encima hacia abajo), con su miembro de encima. */
function displayBlockRefs(objects: CanvasObject[]): BlockRef[] {
  const refs: BlockRef[] = [];
  const vistos = new Set<string>();
  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i];
    const ref = resolveBlock(objects, obj.id);
    if (!ref || vistos.has(ref.key)) continue;
    vistos.add(ref.key);
    refs.push(ref);
  }
  return refs;
}

function sameOrder(a: CanvasObject[], b: CanvasObject[]): boolean {
  return a.length === b.length && a.every((obj, i) => obj.id === b[i].id);
}

/** Saca los objetos dados y los vuelve a insertar juntos en `posicion` del resto (orden del resto intacto). */
function relocateBlock(
  objects: CanvasObject[],
  memberIds: string[],
  insertAt: (rest: CanvasObject[]) => number,
  mapMember?: (obj: CanvasObject) => CanvasObject,
): CanvasObject[] {
  const buscados = new Set(memberIds);
  const members = objects.filter((o) => buscados.has(o.id)).map(mapMember ?? ((o) => o));
  const rest = objects.filter((o) => !buscados.has(o.id));
  const posicion = insertAt(rest);
  const next = [...rest.slice(0, posicion), ...members, ...rest.slice(posicion)];
  return sameOrder(next, objects) && !mapMember ? objects : next;
}

function indexOfId(objects: CanvasObject[], id: string): number {
  return objects.findIndex((o) => o.id === id);
}

/**
 * Primer objeto del tramo contiguo de su grupo que contiene al miembro de
 * encima: al dejar una capa *debajo* del grupo va justo antes de ese
 * objeto, para que el grupo quede entero encima y los objetos sueltos
 * intercalados en un grupo no contiguo no cambien de orden.
 */
function segmentBottomId(objects: CanvasObject[], ref: BlockRef): string {
  if (!ref.groupId) return ref.topmostId;
  let i = indexOfId(objects, ref.topmostId);
  if (i < 0) return ref.topmostId;
  while (i > 0 && objects[i - 1].groupId === ref.groupId) i--;
  return objects[i].id;
}

/** Posición de inserción para quedar justo debajo del bloque (detrás de su tramo). */
function belowIndex(objects: CanvasObject[], rest: CanvasObject[], ref: BlockRef): number {
  return indexOfId(rest, segmentBottomId(objects, ref));
}

/**
 * Sube o baja un bloque un paso en la pila (signo + = hacia adelante,
 * encima). Solo cambia ese bloque: el resto conserva su orden relativo,
 * incluidos los grupos no contiguos. Sin paso posible devuelve lo mismo.
 */
export function moveLayerBlock(
  objects: CanvasObject[],
  key: string,
  direction: 1 | -1,
): CanvasObject[] {
  const ref = resolveBlock(objects, key);
  if (!ref) return objects;
  const display = displayBlockRefs(objects);
  const index = display.findIndex((b) => b.key === ref.key);
  const neighbor = display[index - direction];
  if (index < 0 || !neighbor) return objects;
  if (direction > 0) {
    return relocateBlock(objects, ref.ids, (rest) => indexOfId(rest, neighbor.topmostId) + 1);
  }
  return relocateBlock(objects, ref.ids, (rest) => belowIndex(objects, rest, neighbor));
}

/** Ordena un objeto dentro de su grupo (intercambia posiciones con el miembro vecino). */
export function moveLayerMember(
  objects: CanvasObject[],
  memberId: string,
  direction: 1 | -1,
): CanvasObject[] {
  const obj = objects.find((o) => o.id === memberId);
  if (!obj?.groupId) return objects;
  const members = objects.filter((o) => o.groupId === obj.groupId);
  const pos = members.findIndex((o) => o.id === memberId);
  const partner = members[pos + direction];
  if (!partner) return objects;
  const next = [...objects];
  const i = indexOfId(next, memberId);
  const j = indexOfId(next, partner.id);
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export type LayerPlacement = "above" | "below";

/**
 * Deja un bloque (o un miembro) justo encima (`above`: más al frente) o
 * justo debajo (`below`: más atrás) del bloque destino, como al arrastrar
 * hacia arriba o hacia abajo en el panel. Si se arrastra un miembro sobre
 * otra capa o grupo, sale de su grupo (y si el grupo queda con uno solo,
 * ese también se suelta); si se arrastra dentro de su grupo, se ordena
 * entre sus compañeros. El resto conserva su orden relativo exacto.
 */
export function moveLayerBlockTo(
  objects: CanvasObject[],
  draggedKey: string,
  targetKey: string,
  placement: LayerPlacement,
): CanvasObject[] {
  const draggedObj = draggedKey.startsWith("grupo:")
    ? null
    : (objects.find((o) => o.id === draggedKey) ?? null);
  const draggedRef = resolveBlock(objects, draggedKey);
  const targetRef = resolveBlock(objects, targetKey);
  if (!draggedRef || !targetRef) return objects;

  // Miembro arrastrado dentro de su propio grupo: se ordena entre compañeros.
  const targetObj = targetKey.startsWith("grupo:")
    ? null
    : (objects.find((o) => o.id === targetKey) ?? null);
  if (
    draggedObj?.groupId &&
    targetObj &&
    targetObj.id !== draggedObj.id &&
    targetObj.groupId === draggedObj.groupId
  ) {
    return relocateBlock(objects, [draggedObj.id], (rest) =>
      placement === "above" ? indexOfId(rest, targetObj.id) + 1 : indexOfId(rest, targetObj.id),
    );
  }

  // Miembro soltado sobre el título de su propio grupo: sale del grupo y queda encima.
  if (draggedObj?.groupId && targetKey === `grupo:${draggedObj.groupId}`) {
    const restantes = objects.filter((o) => o.groupId === draggedObj.groupId && o.id !== draggedObj.id);
    const disolverId = restantes.length === 1 ? restantes[0].id : null;
    const sinGrupo = objects.map((o) => {
      if (o.id === draggedObj.id) return { ...o, groupId: undefined };
      if (disolverId && o.id === disolverId) return { ...o, groupId: undefined };
      return o;
    });
    const ancla = restantes[restantes.length - 1];
    if (!ancla) return sinGrupo;
    return relocateBlock(sinGrupo, [draggedObj.id], (rest) => indexOfId(rest, ancla.id) + 1);
  }

  if (draggedRef.key === targetRef.key) return objects;

  // Miembro arrastrado hacia afuera: sale del grupo en el mismo movimiento.
  if (draggedObj?.groupId && !draggedKey.startsWith("grupo:")) {
    const groupId = draggedObj.groupId;
    const restantes = objects.filter((o) => o.groupId === groupId && o.id !== draggedObj.id);
    const disolverId = restantes.length === 1 ? restantes[0].id : null;
    const sinGrupo = objects.map((o) => {
      if (o.id === draggedObj.id) return { ...o, groupId: undefined };
      if (disolverId && o.id === disolverId) return { ...o, groupId: undefined };
      return o;
    });
    return relocateBlock(sinGrupo, [draggedObj.id], (rest) =>
      placement === "above"
        ? indexOfId(rest, targetRef.topmostId) + 1
        : belowIndex(sinGrupo, rest, targetRef),
    );
  }

  return relocateBlock(objects, draggedRef.ids, (rest) =>
    placement === "above"
      ? indexOfId(rest, targetRef.topmostId) + 1
      : belowIndex(objects, rest, targetRef),
  );
}

/**
 * Agrupa los objetos dados dejándolos contiguos en la posición del que
 * está más arriba, con el `groupId` nuevo y en un solo arreglo (un paso de
 * deshacer en el editor). El resto conserva su orden relativo.
 */
export function groupObjects(
  objects: CanvasObject[],
  ids: string[],
  groupId: string,
): CanvasObject[] {
  const buscados = new Set(ids);
  const selected = objects.filter((o) => buscados.has(o.id));
  if (selected.length < 2) return objects;
  const topmostIndex = Math.max(...selected.map((o) => indexOfId(objects, o.id)));
  const antes = objects.slice(0, topmostIndex).filter((o) => !buscados.has(o.id)).length;
  const rest = objects.filter((o) => !buscados.has(o.id));
  const grouped = selected.map((o) => ({ ...o, groupId }));
  return [...rest.slice(0, antes), ...grouped, ...rest.slice(antes)];
}

/** Suelta los grupos que quedaron con un solo objeto (tras borrar o sacar miembros), en el mismo arreglo. */
export function dissolveSingletonGroups(objects: CanvasObject[]): CanvasObject[] {
  const conteo = new Map<string, number>();
  for (const obj of objects) {
    if (obj.groupId) conteo.set(obj.groupId, (conteo.get(obj.groupId) ?? 0) + 1);
  }
  if (![...conteo.values()].some((n) => n === 1)) return objects;
  return objects.map((obj) =>
    obj.groupId && conteo.get(obj.groupId) === 1 ? { ...obj, groupId: undefined } : obj,
  );
}

/** Trae los objetos dados al frente conservando el orden de todos (un solo paso en el editor). */
export function bringToFront(objects: CanvasObject[], ids: Iterable<string>): CanvasObject[] {
  const buscados = new Set(ids);
  const resto = objects.filter((o) => !buscados.has(o.id));
  const elegidos = objects.filter((o) => buscados.has(o.id));
  if (elegidos.length === 0 || resto.length === 0) return objects;
  return [...resto, ...elegidos];
}

/** Envía los objetos dados atrás conservando el orden de todos (un solo paso en el editor). */
export function sendToBack(objects: CanvasObject[], ids: Iterable<string>): CanvasObject[] {
  const buscados = new Set(ids);
  const resto = objects.filter((o) => !buscados.has(o.id));
  const elegidos = objects.filter((o) => buscados.has(o.id));
  if (elegidos.length === 0 || resto.length === 0) return objects;
  return [...elegidos, ...resto];
}

/** Muestra u oculta objetos en un solo arreglo nuevo (un solo paso de deshacer en el editor). */
export function withObjectsHidden(
  objects: CanvasObject[],
  ids: string[],
  hidden: boolean,
): CanvasObject[] {
  const buscados = new Set(ids);
  return objects.map((obj) =>
    buscados.has(obj.id) ? { ...obj, hidden: hidden || undefined } : obj,
  );
}

/**
 * Pone (o quita, con texto vacío) el nombre a mano de un objeto. Recorta y
 * acota a 60 caracteres como la validación; si no cambia nada, devuelve el
 * mismo arreglo para que el editor no cree un paso de deshacer vacío.
 */
export function withObjectName(
  objects: CanvasObject[],
  id: string,
  name: string,
): CanvasObject[] {
  const limpio = name.trim().slice(0, 60);
  let cambio = false;
  const next = objects.map((obj) => {
    if (obj.id !== id) return obj;
    if (limpio === (obj.name ?? "")) return obj;
    cambio = true;
    return { ...obj, name: limpio || undefined };
  });
  return cambio ? next : objects;
}
