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
 * Portal del huésped: SIN encabezado del sitio (pedido del responsable,
 * 17/12/2026: el nombre repetía el de la franja de bienvenida). Mi Estadía
 * lleva su propio encabezado visual (franja verde con hotel e idioma);
 * `checkin` es la ruta vieja que redirige a `mi-estadia#checkin`.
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
 * y en las del huésped no se muestra (sin encabezado del sitio).
 */
export function SiteHeaderGate({
  enabled,
  galeriaHeader,
  children,
}: {
  enabled: boolean;
  /** Encabezado Galería (Etapa 1): reemplaza al común en Reservar/Mi estadía. */
  galeriaHeader?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const segments = pathname.split("/").filter(Boolean);
  // En la app compartida la ruta es /h/{slug}/…; en dominio propio, /… directo.
  const segment = segments[0] === "h" ? segments[2] : segments[0];
  const isGuestPage = segment ? (GUEST_SEGMENTS as readonly string[]).includes(segment) : false;
  if (galeriaHeader && (isGuestPage || segment === "reservar")) return <>{galeriaHeader}</>;
  if (isGuestPage) return null;
  const isSystemPage = segment ? (SYSTEM_SEGMENTS as readonly string[]).includes(segment) : false;

  return enabled || isSystemPage ? <>{children}</> : null;
}
