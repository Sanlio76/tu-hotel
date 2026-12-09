import { headers } from "next/headers";

/**
 * Dominio raíz para los subdominios de los hoteles (Fase C1).
 * Se define con `SITE_ROOT_DOMAIN`; hasta comprar el dominio definitivo se usa
 * un valor de prueba.
 */
export function siteRootDomain(): string {
  const raw = process.env.SITE_ROOT_DOMAIN?.trim() ?? "lagiraldilla.site";
  return raw.replace(/^\.+/, "").replace(/\/+$/, "").toLowerCase();
}

/**
 * Ruta base del sitio público según cómo se sirve:
 *  - por dominio propio → "" (los enlaces salen relativos a la raíz);
 *  - por la app compartida → "/h/{slug}".
 * El middleware fija `x-site-base-path: /` cuando sirve por dominio.
 */
export async function publicBasePath(slug: string): Promise<string> {
  const viaDomain = (await headers()).get("x-site-base-path") === "/";
  return viaDomain ? "" : `/h/${slug}`;
}
