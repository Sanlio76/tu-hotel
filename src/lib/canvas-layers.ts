import type { CanvasObject } from "./website-model";

/**
 * Lógica pura del panel Capas (Fase 2A): nombre visible de cada objeto,
 * bloques de grupo (abierto/cerrado solo en la vista), reordenar por
 * botones o arrastrando y mostrar/ocultar. El orden del arreglo de objetos
 * es el de dibujo (de atrás hacia adelante); el panel lo muestra al revés,
 * empezando por lo que queda encima de todo.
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

export type LayerBlock =
  | { kind: "single"; object: CanvasObject }
  | { kind: "group"; groupId: string; objects: CanvasObject[] };

/** Clave estable de un bloque para arrastrar y reordenar (un grupo se mueve entero). */
export function layerBlockKey(block: LayerBlock): string {
  return block.kind === "group" ? `grupo:${block.groupId}` : block.object.id;
}

/**
 * Bloques de atrás hacia adelante (orden del arreglo). Un grupo ocupa el
 * lugar de su miembro de encima (el último en el arreglo) y sus objetos
 * quedan juntos y en su orden, aunque entre ellos hubiera otros objetos.
 */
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

function unfoldBackToFront(blocks: LayerBlock[]): CanvasObject[] {
  const out: CanvasObject[] = [];
  for (const block of blocks) {
    if (block.kind === "group") out.push(...block.objects);
    else out.push(block.object);
  }
  return out;
}

/**
 * Bloques como los muestra el panel: lo de encima primero. Dentro de un
 * grupo abierto, el de encima de cada objeto también va primero.
 */
export function layerBlocks(objects: CanvasObject[]): LayerBlock[] {
  return blocksBackToFront(objects)
    .reverse()
    .map((block) =>
      block.kind === "group"
        ? { ...block, objects: [...block.objects].reverse() }
        : block,
    );
}

function findBlockIndex(blocks: LayerBlock[], key: string): number {
  return blocks.findIndex((block) => layerBlockKey(block) === key);
}

/**
 * Sube o baja un bloque un paso en la pila (signo + = hacia adelante,
 * encima). Devuelve el arreglo nuevo o el mismo si ya está en un extremo.
 */
export function moveLayerBlock(
  objects: CanvasObject[],
  key: string,
  direction: 1 | -1,
): CanvasObject[] {
  const blocks = blocksBackToFront(objects);
  const index = findBlockIndex(blocks, key);
  if (index < 0) return objects;
  const target = index + direction;
  if (target < 0 || target >= blocks.length) return objects;
  [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
  return unfoldBackToFront(blocks);
}

/**
 * Deja el bloque arrastrado justo encima del bloque destino (al soltarlo
 * sobre esa fila del panel). Devuelve el mismo arreglo si no cambia nada.
 */
export function moveLayerBlockTo(
  objects: CanvasObject[],
  draggedKey: string,
  targetKey: string,
): CanvasObject[] {
  if (draggedKey === targetKey) return objects;
  const blocks = blocksBackToFront(objects);
  const from = findBlockIndex(blocks, draggedKey);
  const to = findBlockIndex(blocks, targetKey);
  if (from < 0 || to < 0) return objects;
  const [dragged] = blocks.splice(from, 1);
  const insertAt = blocks.findIndex((block) => layerBlockKey(block) === targetKey) + 1;
  blocks.splice(insertAt, 0, dragged);
  return unfoldBackToFront(blocks);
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
