import type { ReactNode } from "react";

/**
 * Plantilla de página del panel (Paquete 20): título en la tipografía de marca,
 * una frase que explica la pantalla y la acción principal arriba a la derecha.
 * El contenido (pestañas, tablas, paneles) va como `children`.
 */
export function PageTemplate({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  /** Acción principal (botón o enlace con aspecto de botón). */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-brand text-2xl font-bold tracking-tight text-[#1C2624]">{title}</h1>
          {description ? <p className="max-w-2xl text-sm text-stone-600">{description}</p> : null}
        </div>
        {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
      </header>
      {children}
    </div>
  );
}

/** Clase del botón principal de una plantilla (laguna, objetivo táctil de 44 px). */
export const primaryActionClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-800 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700";
