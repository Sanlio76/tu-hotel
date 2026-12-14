import type { ReactNode } from "react";

import { buttonClass } from "./button";
import { PageHeader } from "./page-header";

/**
 * Plantilla de página del panel (Paquete 20): el encabezado único
 * (`PageHeader`: título de marca, frase y acción principal arriba a la
 * derecha) y el contenido (pestañas, tablas, paneles) como `children`.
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
      <PageHeader title={title} description={description} actions={action} />
      {children}
    </div>
  );
}

/** Clase del botón principal de una plantilla: la de `Button` primario grande (44 px). */
export const primaryActionClass = buttonClass("primary", "lg");
