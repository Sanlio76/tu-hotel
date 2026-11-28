import type { CanvasObject } from "@/lib/website";

/**
 * Identificador corto para los objetos del lienzo.
 *
 * Vive en un módulo aparte (sin dependencias de servidor) para poder usarlo
 * tanto desde el editor como desde el lienzo, que son componentes de cliente.
 */
export function newObjectId(): string {
  return Math.random().toString(36).slice(2, 9);
}

/**
 * Copia profunda de objetos del lienzo con id nuevo y desplazamiento.
 *
 * - Las copias nacen **desbloqueadas**: si no, no se podrían mover.
 * - Si los originales estaban agrupados, las copias forman **un grupo nuevo**
 *   (mismo `groupId` entre ellas, distinto del original).
 */
export function cloneObjects(objs: CanvasObject[], dx: number, dy: number): CanvasObject[] {
  const groups = new Map<string, string>();
  return objs.map((o) => {
    const copy = JSON.parse(JSON.stringify(o)) as CanvasObject;
    copy.id = newObjectId();
    copy.x = o.x + dx;
    copy.y = o.y + dy;
    copy.locked = false;
    if (o.groupId) {
      let g = groups.get(o.groupId);
      if (!g) {
        g = newObjectId();
        groups.set(o.groupId, g);
      }
      copy.groupId = g;
    }
    return copy;
  });
}
