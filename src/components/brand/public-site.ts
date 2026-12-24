/**
 * ¿La página actual es del sitio público de un hotel (`/h/[slug]`, también
 * por subdominio o dominio propio)? En esas páginas no va la marca tuhotel
 * al cargar (logo animado ni su precarga); la barra fina usa el color del
 * hotel. El panel y el login no son páginas públicas de hotel.
 */
export function isHotelPublicPath(pathname: string): boolean {
  const segment = pathname.split("/").filter(Boolean)[0];
  return segment === "h";
}

export function isHotelPublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".workers.dev")) return false;
  if (
    host === "tuhotel.app" ||
    host === "tuhotel.site" ||
    host === "plataforma.tuhotel.app" ||
    host === "plataforma.tuhotel.site"
  ) {
    return false;
  }
  return true;
}

export function isHotelPublicPage(pathname: string, hostname: string): boolean {
  return isHotelPublicPath(pathname) || isHotelPublicHost(hostname);
}
