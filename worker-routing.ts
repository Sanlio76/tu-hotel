/**
 * Ruta interna de un sitio de hotel al servir su dominio propio.
 *
 * El encabezado del sitio y las redirecciones de la app generan rutas ya
 * antepuestas (`/h/{slug}/...`, p. ej. el botón «Reservar»). En el
 * subdominio del hotel esas rutas llegan tal cual, así que anteponer el
 * prefijo otra vez producía `/h/{slug}/h/{slug}/…` → 404. Esta función,
 * pura y testeable, solo antepone cuando la ruta todavía no lo trae.
 */
export function sitePathForSlug(pathname: string, slug: string): string {
  const prefix = `/h/${slug}`;
  if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
    return pathname;
  }
  return pathname === "/" ? prefix : `${prefix}${pathname}`;
}
