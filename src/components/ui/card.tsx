import type { ReactNode } from "react";

/** Contenedor estándar de panel (tarjeta blanca con borde). */
export function Card({
  title,
  description,
  footer,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-stone-200 bg-white shadow-sm p-6 ${className}`}
    >
      {title ? (
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-stone-900">{title}</h2>
          {description ? (
            <p className="text-sm text-stone-600">{description}</p>
          ) : null}
        </div>
      ) : null}
      <div className={title ? "mt-4 space-y-4" : "space-y-4"}>{children}</div>
      {footer ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-4">
          {footer}
        </div>
      ) : null}
    </section>
  );
}
