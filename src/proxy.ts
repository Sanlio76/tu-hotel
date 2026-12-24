import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  allowedWhilePasswordChangePending,
  CHANGE_PASSWORD_PATH,
  mustChangePassword,
} from "@/lib/auth/temp-password";

/**
 * Refresca la sesión de Supabase en cada request.
 * Si el entorno no está configurado, deja pasar: las páginas muestran el aviso
 * de configuración en lugar de romper el arranque.
 */
/** ¿El host es el sitio público de un hotel (subdominio/dominio propio)? Mismo criterio que el Worker. */
function isHotelSiteHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".workers.dev")) return false;
  const root = (process.env.SITE_ROOT_DOMAIN ?? "tuhotel.site").toLowerCase();
  const appHost = process.env.APP_HOST?.toLowerCase();
  return host !== root && host !== `plataforma.${root}` && (!appHost || host !== appHost);
}

export default async function proxy(request: NextRequest) {
  // Para que el layout raíz sepa si es página pública de hotel (sin marca al cargar).
  request.headers.set("x-pathname", request.nextUrl.pathname);
  request.headers.set("x-hotel-site", isHotelSiteHost(request.nextUrl.hostname) ? "1" : "0");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // No usar getSession() acá: getUser() valida el token contra el servidor.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Contraseña temporal (D-191): hasta cambiarla, solo se puede ir al cambio.
  const pathname = request.nextUrl.pathname;
  if (mustChangePassword(user) && !allowedWhilePasswordChangePending(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Tenés que cambiar la contraseña temporal antes de seguir." },
        { status: 403 },
      );
    }
    const target = request.nextUrl.clone();
    target.pathname = CHANGE_PASSWORD_PATH;
    target.search = "";
    const redirect = NextResponse.redirect(target);
    // Conserva las cookies de sesión que el refresco haya renovado.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
