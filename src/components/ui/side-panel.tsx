import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Panel lateral de edición (Paquete 20): se abre a la derecha (~420 px; a
 * pantalla completa en el celular), con título, botón cerrar y un pie fijo de
 * acciones. Lo abre y cierra la URL (`closeHref`), así funciona sin JavaScript
 * y sobrevive a recargar.
 */
export function SidePanel({
  title,
  subtitle,
  closeHref,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  closeHref: string;
  children: ReactNode;
  /** Acciones del pie (Guardar, Dar de baja…), siempre visibles. */
  footer?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <Link
        href={closeHref}
        scroll={false}
        aria-label="Cerrar el panel"
        tabIndex={-1}
        className="absolute inset-0 bg-[#1C2624]/30"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex h-full w-full flex-col bg-white shadow-xl sm:w-[420px]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-brand text-lg font-bold text-[#1C2624]">{title}</h2>
            {subtitle ? <p className="text-xs text-stone-500">{subtitle}</p> : null}
          </div>
          <Link
            href={closeHref}
            scroll={false}
            aria-label="Cerrar"
            className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-xl text-stone-500 hover:bg-stone-100"
          >
            ×
          </Link>
        </header>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? (
          <footer className="space-y-3 border-t border-stone-200 bg-[#F6F3EC] px-5 py-4">{footer}</footer>
        ) : null}
      </aside>
    </div>
  );
}

/** Grupo de campos dentro del panel lateral, con su título. */
export function PanelGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">{title}</h3>
      {children}
    </section>
  );
}
