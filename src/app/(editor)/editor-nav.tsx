"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/editor/eventos", label: "Mis eventos" },
  { href: "/editor/eventos/nuevo", label: "Nuevo evento" },
  { href: "/editor/estadisticas", label: "Estadísticas" },
  { href: "/editor/pagos", label: "Pagos" },
  { href: "/editor/cuenta", label: "Mi cuenta" },
];

/**
 * Navegación propia del portal de editores de agenda (Paquete 13).
 * Sin hoteles, sin reservas: solo los eventos de su organizador.
 */
export function EditorNav() {
  const pathname = usePathname() ?? "";

  return (
    <nav
      aria-label="Agenda"
      className="mt-14 flex gap-1 overflow-x-auto border-b border-stone-200 bg-white px-4 sm:px-6 lg:hidden"
    >
      {ITEMS.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "bg-stone-100 text-stone-900"
                : "text-stone-600 hover:bg-stone-50 hover:text-stone-900"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
