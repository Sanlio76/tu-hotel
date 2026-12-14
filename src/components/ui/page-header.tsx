import type { ReactNode } from "react";

/**
 * Encabezado de página: título, descripción opcional y acciones a la derecha.
 * Único encabezado del panel (Paquete 20, Fase B): título en la tipografía de
 * marca (Quicksand 700) y color tinta. `PageTemplate` lo usa por dentro.
 */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumb?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1">
        {breadcrumb ? (
          <p className="text-sm text-stone-500">{breadcrumb}</p>
        ) : null}
        <h1 className="font-brand text-2xl font-bold tracking-tight text-[#1C2624]">{title}</h1>
        {description ? (
          <p className="max-w-2xl text-sm text-stone-600">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}
