import Link from "next/link";

/**
 * Pestañas por URL (?tab=…): enlaces reales, navegables por teclado
 * (Tab + Enter) y con estado actual anunciado (aria-current).
 * `count` muestra un contador junto al nombre; `tone="accent"` las muestra
 * como botones píldora (activa rellena verde marca, diseño A+N2 17/12/2026).
 * `tone="display"` (Recepción etapa 1): número grande sobre la etiqueta y
 * subrayado de acento; `shortLabel` se usa en pantallas chicas y el nombre
 * accesible conserva siempre la etiqueta completa con su contador.
 * Sin esas opciones se ven como siempre (Configuración no cambia).
 */
export function Tabs({
  tabs,
  activeId,
  tone = "brand",
  label = "Secciones",
}: {
  tabs: Array<{ id: string; label: string; shortLabel?: string; href: string; count?: number }>;
  activeId: string;
  tone?: "brand" | "accent" | "display";
  label?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={
        tone === "accent"
          ? "flex gap-2 overflow-x-auto pb-1 sm:flex-wrap"
          : tone === "display"
            ? "flex border-b border-[var(--rec-line,#E4E4DF)]"
            : "flex flex-wrap gap-1 border-b border-stone-200"
      }
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        if (tone === "display") {
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              aria-label={tab.count !== undefined ? `${tab.label} ${tab.count}` : tab.label}
              className={`relative flex min-h-[var(--rec-control-h,44px)] min-w-0 flex-1 flex-col items-start justify-end px-1 pt-1 pb-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-inset sm:px-2 ${
                active
                  ? "text-[var(--rec-accent,#134E48)]"
                  : "text-[var(--rec-muted,#5C6663)] hover:text-[var(--rec-ink,#1C2624)]"
              }`}
            >
              {tab.count !== undefined ? (
                <span
                  aria-hidden="true"
                  className="rec-display order-1 text-[26px] leading-none font-extrabold tabular-nums sm:text-4xl"
                >
                  {tab.count}
                </span>
              ) : null}
              <span
                aria-hidden="true"
                className="order-2 mt-1 text-[12px] leading-tight font-semibold whitespace-nowrap sm:text-sm"
              >
                {tab.shortLabel ? (
                  <>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </>
                ) : (
                  tab.label
                )}
              </span>
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 bottom-0 h-[3px] ${
                  active ? "bg-[var(--rec-accent,#134E48)]" : "bg-transparent"
                }`}
              />
            </Link>
          );
        }
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={
              tone === "accent"
                ? `inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-1 ${
                    active
                      ? "bg-brand-800 text-white shadow-sm"
                      : "border border-stone-300 bg-white text-stone-600 hover:border-stone-400 hover:text-stone-900"
                  }`
                : `-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:border-brand-700 ${
                    active
                      ? "border-brand-800 text-brand-900"
                      : "border-transparent text-stone-500 hover:border-stone-300 hover:text-stone-900"
                  }`
            }
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`rounded-full px-1.5 text-xs tabular-nums ${
                  active
                    ? tone === "accent"
                      ? "bg-white/20 text-white"
                      : "bg-[#F6F3EC] text-[#1C2624]"
                    : "bg-stone-100 text-stone-500"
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
