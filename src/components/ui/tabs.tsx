import Link from "next/link";

/**
 * Pestañas por URL (?tab=…): enlaces reales, navegables por teclado
 * (Tab + Enter) y con estado actual anunciado (aria-current).
 * `count` muestra un contador junto al nombre; `tone="accent"` subraya la
 * activa con el dorado picaporte (Paquete 20). Sin esas opciones se ven como
 * siempre (Configuración no cambia).
 */
export function Tabs({
  tabs,
  activeId,
  tone = "brand",
  label = "Secciones",
}: {
  tabs: Array<{ id: string; label: string; href: string; count?: number }>;
  activeId: string;
  tone?: "brand" | "accent";
  label?: string;
}) {
  const activeClass =
    tone === "accent"
      ? "border-accent-600 text-[#1C2624]"
      : "border-brand-800 text-brand-900";
  return (
    <nav
      aria-label={label}
      className={`flex border-b border-stone-200 ${tone === "accent" ? "gap-0 overflow-x-auto sm:gap-1" : "flex-wrap gap-1"}`}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 text-sm font-medium outline-none transition-colors focus-visible:border-brand-700 ${
              tone === "accent" ? "min-h-11 px-2 sm:px-3" : "px-3 py-2"
            } ${
              active
                ? activeClass
                : "border-transparent text-stone-500 hover:border-stone-300 hover:text-stone-900"
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  active ? "bg-[#F6F3EC] text-[#1C2624]" : "bg-stone-100 text-stone-500"
                }`}
              >
                {tab.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
