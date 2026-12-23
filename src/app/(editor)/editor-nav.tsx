"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/editor/eventos", label: "Mis eventos", icon: "▤" },
  { href: "/editor/eventos/nuevo", label: "Nuevo", icon: "＋" },
  { href: "/editor/estadisticas", label: "Estadísticas", icon: "◔" },
  { href: "/editor/pagos", label: "Pagos", icon: "$" },
  { href: "/editor/cuenta", label: "Mi cuenta", icon: "☺" },
];

/** «Mis eventos» se marca también dentro de un evento, pero no en «Nuevo». */
function isActive(pathname: string, href: string): boolean {
  if (href === "/editor/eventos") {
    return pathname === href || (pathname.startsWith(`${href}/`) && !pathname.startsWith(`${href}/nuevo`));
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Pantalla de un evento: el estudio ocupa todo el espacio y maneja su propio scroll. */
function isStudio(pathname: string): boolean {
  return /^\/editor\/eventos\/[^/]+$/.test(pathname) && pathname !== "/editor/eventos/nuevo";
}

/**
 * Riel izquierdo del portal de Agenda (D-197, H23), con el lenguaje del editor
 * del sitio: íconos con texto, 64 px, el activo en el color de la marca.
 * Sin hoteles ni reservas: solo lo del organizador.
 */
export function EditorRail() {
  const pathname = usePathname() ?? "";
  return (
    <nav
      aria-label="Agenda"
      className="hidden w-16 shrink-0 flex-col items-center gap-1 border-r border-stone-200 bg-stone-50 py-2 lg:flex"
    >
      {ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            title={item.label}
            className={`flex w-14 flex-col items-center gap-0.5 rounded-lg py-1.5 text-center text-[10px] font-medium leading-tight ${
              active ? "bg-[var(--ed-accent,#134E48)] text-white" : "text-stone-600 hover:bg-stone-200/70"
            }`}
          >
            <span className="text-base leading-none" aria-hidden="true">
              {item.icon}
            </span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** En el celular el riel pasa a pestañas debajo de la barra superior. */
export function EditorNav() {
  const pathname = usePathname() ?? "";
  return (
    <nav
      aria-label="Agenda"
      className="flex shrink-0 gap-1 overflow-x-auto border-b border-stone-200 bg-white px-3 lg:hidden"
    >
      {ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "border-brand-800 text-stone-900"
                : "border-transparent text-stone-600 hover:text-stone-900"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Área de contenido: las pantallas comunes scrollean centradas; el estudio usa todo el ancho. */
export function EditorMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  if (isStudio(pathname)) {
    return <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</main>;
  }
  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">{children}</div>
    </main>
  );
}
