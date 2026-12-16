"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Páginas del sistema: siempre muestran el encabezado completo, aunque el
 * hotel lo apague en las suyas, para que el huésped pueda volver (inicio,
 * reservas).
 */
const SYSTEM_SEGMENTS = ["reservar", "agenda", "privacidad"] as const;

/**
 * Portal del huésped (M3): encabezado reducido (nombre del hotel + idioma,
 * sin Reservar ni navegación del sitio), siempre visible. `checkin` es la
 * ruta vieja que redirige a `mi-estadia#checkin` (el segmento histórico
 * «check-in» de esta lista nunca existió como ruta).
 */
const GUEST_SEGMENTS = ["mi-estadia", "checkin"] as const;

/**
 * Decide si se dibuja el encabezado fijo según la ruta actual.
 *
 * El layout de `/h/[slug]` es compartido entre las páginas del editor y las
 * del sistema, y no recibe la ruta: este componente cliente la lee con
 * `usePathname()` (en SSR y al navegar) y muestra u oculta el encabezado ya
 * armado por el servidor, sin duplicarlo ni tocar la carga de tema/fuentes.
 *
 * `enabled` es `siteHeaderEnabled(content)`: con el encabezado apagado solo
 * se oculta en las páginas del hotel; en las del sistema se muestra siempre,
 * y en las del huésped se muestra el reducido (`reducedHeader`).
 */
export function SiteHeaderGate({
  enabled,
  reducedHeader,
  children,
}: {
  enabled: boolean;
  reducedHeader: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const segments = pathname.split("/").filter(Boolean);
  // En la app compartida la ruta es /h/{slug}/…; en dominio propio, /… directo.
  const segment = segments[0] === "h" ? segments[2] : segments[0];
  const isGuestPage = segment ? (GUEST_SEGMENTS as readonly string[]).includes(segment) : false;
  if (isGuestPage) return <>{reducedHeader}</>;
  const isSystemPage = segment ? (SYSTEM_SEGMENTS as readonly string[]).includes(segment) : false;

  return enabled || isSystemPage ? <>{children}</> : null;
}
