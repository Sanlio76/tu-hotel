/**
 * Identificador corto para los objetos del lienzo.
 *
 * Vive en un módulo aparte (sin dependencias de servidor) para poder usarlo
 * tanto desde el editor como desde el lienzo, que son componentes de cliente.
 */
export function newObjectId(): string {
  return Math.random().toString(36).slice(2, 9);
}
