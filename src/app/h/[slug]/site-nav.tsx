"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Menú de navegación del sitio (solo se muestra cuando hay más de una página).
 * La primera página es el inicio (`/h/{slug}`); el resto, `/h/{slug}/{pageSlug}`.
 */
export function SiteNav({
  slug,
  pages,
}: {
  slug: string;
  pages: Array<{ slug: string; title: string }>;
}) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-wrap items-center gap-1">
      {pages.map((page, index) => {
        const href = index === 0 ? `/h/${slug}` : `/h/${slug}/${page.slug}`;
        const active = index === 0 ? pathname === `/h/${slug}` : pathname === href;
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
