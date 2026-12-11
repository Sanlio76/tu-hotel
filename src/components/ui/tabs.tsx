import Link from "next/link";

/**
 * Pestañas por URL (?tab=…): enlaces reales, navegables por teclado
 * (Tab + Enter) y con estado actual anunciado (aria-current).
 */
export function Tabs({
  tabs,
  activeId,
}: {
  tabs: Array<{ id: string; label: string; href: string }>;
  activeId: string;
}) {
  return (
    <nav aria-label="Secciones" className="flex flex-wrap gap-1 border-b border-stone-200">
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:border-brand-700 ${
              active
                ? "border-brand-800 text-brand-900"
                : "border-transparent text-stone-500 hover:border-stone-300 hover:text-stone-900"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
