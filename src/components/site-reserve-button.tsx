"use client";

import type { CSSProperties, ReactNode } from "react";

/**
 * Botón de acción "reserve" del lienzo. El lienzo renderiza dos ramas
 * (escritorio y celular) con ids únicos (`site-booking-desktop` /
 * `site-booking-mobile`): al hacer clic se busca el que esté visible
 * (`offsetParent !== null`) y se scrollea hasta él. Sin JS exitosa,
 * queda el respaldo nativo `href="#site-booking"`.
 */
export function scrollToVisibleBooking(): boolean {
  if (typeof document === "undefined") return false;
  const el = ["site-booking-mobile", "site-booking-desktop"]
    .map((id) => document.getElementById(id))
    .find((candidate) => candidate !== null && candidate.offsetParent !== null);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  return true;
}

export function SiteReserveButton({
  style,
  children,
}: {
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <a
      href="#site-booking"
      style={style}
      onClick={(event) => {
        if (scrollToVisibleBooking()) event.preventDefault();
      }}
    >
      {children}
    </a>
  );
}
