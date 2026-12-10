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
