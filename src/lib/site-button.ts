import type { CanvasObject } from "@/lib/website-model";

/**
 * Lógica pura de los botones del sitio. Vive en un módulo sin dependencias de
 * servidor para poder usarse desde el componente cliente del render público.
 */

/** Texto visible de un botón. */
export function buttonLabel(obj: CanvasObject): string {
  return obj.label?.trim() || "Reservar";
}

/**
 * Enlace de un botón según su acción, sanitizando el destino:
 *  - reserve  → ancla al widget de reserva (`#site-booking`);
 *  - whatsapp → `https://wa.me/<dígitos>`;
 *  - phone    → `tel:<número>`;
 *  - url      → solo `http(s)://` o rutas internas `/` (nunca `javascript:`);
 *  - page     → otra página del sitio (`sitePath` / `sitePath/{destino}`).
 * Devuelve `null` si el destino no es válido (el botón se muestra inerte).
 */
export function buttonHref(
  obj: CanvasObject,
  opts?: { sitePath?: string; homeSlug?: string },
): string | null {
  const action = obj.action ?? "reserve";
  const target = (obj.target ?? "").trim();
  if (action === "reserve") return "#site-booking";
  if (action === "whatsapp") {
    const digits = target.replace(/\D/g, "");
    return digits ? `https://wa.me/${digits}` : null;
  }
  if (action === "phone") {
    const clean = target.replace(/[^\d+]/g, "");
    return clean ? `tel:${clean}` : null;
  }
  if (action === "url") {
    return /^(https?:\/\/|\/)/i.test(target) ? target : null;
  }
  if (action === "page") {
    if (opts?.sitePath === undefined) return null;
    const root = (opts.sitePath.trim() || "/").replace(/\/+$/, "") || "/";
    if (!target) return root;
    if (opts?.homeSlug && target === opts.homeSlug) return root;
    return `${root}/${target}`;
  }
  return null;
}
