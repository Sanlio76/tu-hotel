/**
 * Datos de contacto del sitio publicado.
 *
 * El editor de bloques pre-armados fue reemplazado por el lienzo único (D-076).
 * El aviso de una solicitud web ya no puede leer el bloque `contact`: busca el
 * primer email válido en los objetos de texto del lienzo publicado.
 */

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const MAX_EMAIL_LENGTH = 254;

/**
 * Devuelve el primer email encontrado en los textos del lienzo, en minúsculas.
 * Tolera contenido ausente o malformado: ante la duda, no hay aviso.
 */
export function contactEmailFromCanvas(content: unknown): string | null {
  if (!content || typeof content !== "object") return null;

  const canvas = (content as { canvas?: unknown }).canvas;
  if (!canvas || typeof canvas !== "object") return null;

  const objects = (canvas as { objects?: unknown }).objects;
  if (!Array.isArray(objects)) return null;

  for (const object of objects) {
    if (!object || typeof object !== "object") continue;

    const candidate = object as { type?: unknown; text?: unknown };
    if (candidate.type !== "text" || typeof candidate.text !== "string") continue;

    const match = candidate.text.match(EMAIL_PATTERN)?.[0];
    if (!match) continue;

    const email = match.toLowerCase();
    if (email.length <= MAX_EMAIL_LENGTH) return email;
  }

  return null;
}
