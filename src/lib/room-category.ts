/** Helpers puros de categorías de habitación (sin dependencias de servidor). */

const MAX_PHOTO_URL_LENGTH = 500;

/** Valida una URL de foto: http/https, no vacía y hasta 500 caracteres. */
export function isValidPhotoUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_PHOTO_URL_LENGTH) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Foto a mostrar para una categoría: la del hotel si es válida; si no, el
 * placeholder ficticio (mismo seed por código, para que no cambie al recargar).
 */
export function categoryPhotoUrl(category: {
  code: string;
  photo_url?: string | null;
}): string {
  const photo = category.photo_url?.trim();
  if (photo && isValidPhotoUrl(photo)) return photo;
  return `https://picsum.photos/seed/habitacion-${category.code}/800/500`;
}

/** Cuántas fotos de habitaciones se muestran por tipo en la web (E.154). */
export const MAX_ROOM_PHOTOS = 4;

/**
 * Agrupa por tipo las fotos de las habitaciones, en el orden recibido. Descarta las inválidas,
 * las repetidas y las iguales a la foto del tipo, y se queda con `MAX_ROOM_PHOTOS` por tipo.
 * Las habitaciones sin tipo no se muestran: en la web se reserva un tipo.
 */
export function groupRoomPhotos(
  rooms: Array<{ category_id: string | null; photo_url: string | null }>,
  categoryPhoto: Map<string, string | null | undefined>,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const room of rooms) {
    const photo = room.photo_url?.trim();
    if (!room.category_id || !photo || !isValidPhotoUrl(photo)) continue;
    if (photo === categoryPhoto.get(room.category_id)?.trim()) continue;
    const list = out.get(room.category_id) ?? [];
    if (list.length >= MAX_ROOM_PHOTOS || list.includes(photo)) continue;
    list.push(photo);
    out.set(room.category_id, list);
  }
  return out;
}
