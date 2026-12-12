"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Menú de navegación del sitio (solo se muestra cuando hay más de una página).
 * `basePath` es "" (servido por dominio propio) o "/h/{slug}" (app compartida).
 * El orden y el nombre visible vienen del menú editado en el panel de páginas.
 */
export function SiteNav({
  basePath,
  pages,
  homeSlug,
}: {
  basePath: string;
  pages: Array<{ slug: string; label: string }>;
  /** Slug de la página de inicio: su enlace apunta a la raíz. */
  homeSlug?: string;
}) {
  const pathname = usePathname();
  const root = basePath || "/";

  return (
    <nav className="flex flex-wrap items-center gap-1">
      {pages.map((page) => {
        const href = page.slug === homeSlug ? root : `${root}/${page.slug}`;
        const active = pathname === href || (href !== root && pathname === `${href}/`);
        return (
          <Link
            key={page.slug}
            href={href}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "bg-[var(--site-primary)] text-white"
                : "text-[var(--site-text)] hover:bg-stone-100"
            }`}
          >
            {page.label}
          </Link>
        );
      })}
    </nav>
  );
}
