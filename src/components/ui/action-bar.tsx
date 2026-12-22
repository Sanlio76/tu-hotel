import type { ReactNode } from "react";

/**
 * Barra de acción fija abajo (pensada para celular): la acción principal
 * queda al alcance del pulgar sin perderse al hacer scroll. El alto y
 * el fondo salen de los tokens del scope (`--rec-*`); el usuario decide
 * en qué tamaños se muestra con `className` (p. ej. `sm:hidden`).
 */
export function ActionBar({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 bg-[var(--rec-bg,#F7F7F5)] px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] ${className}`}
    >
      {children}
    </div>
  );
}
