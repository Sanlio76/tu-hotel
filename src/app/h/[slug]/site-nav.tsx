"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Menú de navegación del sitio (solo se muestra cuando hay más de una página).
 * `basePath` es "" (servido por dominio propio) o "/h/{slug}" (app compartida).
 */
export function SiteNav({
  basePath,
  pages,
}: {
  basePath: string;
  pages: Array<{ slug: string; title: string }>;
}) {
  const pathname = usePathname();
  const root = basePath || "/";

  return (
    <nav className="flex flex-wrap items-center gap-1">
      {pages.map((page, index) => {
        const href = index === 0 ? root : `${root}/${page.slug}`;
        const active = index === 0 ? pathname === root : pathname === href;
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
            {page.title}
          </Link>
        );
      })}
    </nav>
  );
}
