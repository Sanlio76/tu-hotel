import type { ButtonAction, CanvasObject, SiteLink } from "@/lib/website-model";

/**
 * Lógica pura de los enlaces del sitio. Vive en un módulo sin dependencias de
 * servidor para poder usarse desde el componente cliente del render público.
 */

/** Texto visible de un botón. */
export function buttonLabel(obj: CanvasObject): string {
  return obj.label?.trim() || "Reservar";
}

/**
 * Enlace según la acción y el destino, sanitizando el valor:
 *  - reserve  → ancla al widget de reserva (`#site-booking`);
 *  - whatsapp → `https://wa.me/<dígitos>`;
 *  - phone    → `tel:<número>`;
 *  - url      → solo `http(s)://` o rutas internas `/` (nunca `javascript:`);
 *  - page     → otra página del sitio (`sitePath` / `sitePath/{destino}`).
 * Devuelve `null` si el destino no es válido (el objeto se muestra inerte).
 */
export function linkHref(
  link: Pick<SiteLink, "action" | "target">,
  opts?: { sitePath?: string; homeSlug?: string },
): string | null {
  const action: ButtonAction = link.action;
  const target = (link.target ?? "").trim();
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
    // Solo http(s) o rutas internas de una barra (nunca protocol-relative `//`).
    if (/^https?:\/\//i.test(target)) return target;
    if (/^\/(?!\/)/.test(target)) return target;
    return null;
  }
  if (action === "page") {
    if (opts?.sitePath === undefined) return null;
    const root = (opts.sitePath.trim() || "/").replace(/\/+$/, "") || "/";
    if (!target) return root;
    // Mismo patrón que el slug de página del esquema: evita `../` u otras rutas.
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(target)) return null;
    if (opts?.homeSlug && target === opts.homeSlug) return root;
    return `${root}/${target}`;
  }
  return null;
}

/**
 * Enlace efectivo de un objeto: primero su `link` explícito y, si no tiene,
 * la acción propia de un botón (compatibilidad con sitios ya guardados).
 */
export function objectHref(
  obj: CanvasObject,
  opts?: { sitePath?: string; homeSlug?: string },
): string | null {
  if (obj.link) return linkHref(obj.link, opts);
  if (obj.type === "button") {
    return linkHref(
      { action: obj.action ?? "reserve", target: obj.target },
      opts,
    );
  }
  return null;
}

/** ¿El objeto tiene un enlace configurado? (para el indicador del lienzo). */
export function hasObjectLink(obj: CanvasObject): boolean {
  return Boolean(obj.link);
}

/** Acción de botón heredada (compatibilidad con `buttonHref` de los tests). */
export function buttonHref(
  obj: CanvasObject,
  opts?: { sitePath?: string; homeSlug?: string },
): string | null {
  return linkHref(
    { action: obj.action ?? "reserve", target: obj.target },
    opts,
  );
}

/** ¿El enlace debe abrirse en otra pestaña? (destinos externos). */
export function linkOpensNewTab(link?: Pick<SiteLink, "action">): boolean {
  return link?.action === "url" || link?.action === "whatsapp";
}

/** Texto accesible del enlace de un objeto no interactivo. */
export function objectLinkLabel(obj: CanvasObject): string {
  if (obj.type === "text") return obj.text?.split("\n")[0].trim() || "Abrir enlace";
  if (obj.type === "image") return obj.alt?.trim() || "Abrir imagen";
  if (obj.type === "carousel") return obj.images?.[0]?.alt?.trim() || "Abrir galería";
  if (obj.type === "button") return buttonLabel(obj);
  return "Abrir enlace";
}
