import Link from "next/link";
import type { ReactNode } from "react";

export type FilterTableColumn<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  className?: string;
  /** La celda lleva sus propios enlaces: no envolverla en el enlace de la fila (evita `<a>` anidados). */
  plain?: boolean;
};

/**
 * Tabla con filtros (Paquete 20): buscador y chips arriba, filas que abren su
 * panel de edición (`rowHref`). En el celular la tabla se desplaza en
 * horizontal en lugar de convertirse en tarjetas. Todo el estado de filtros
 * vive en la URL (formulario GET), igual que el resto del panel.
 */
export function FilterTable<T>({
  columns,
  rows,
  rowKey,
  rowHref,
  rowLabel,
  search,
  chips,
  empty,
  footer,
}: {
  columns: FilterTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Enlace que abre la fila (su panel). Sin esto, las filas no son enlaces. */
  rowHref?: (row: T) => string;
  /** Nombre accesible del enlace de la fila (p. ej. «Habitación 102»). */
  rowLabel?: (row: T) => string;
  search?: {
    name: string;
    value: string;
    placeholder: string;
    label: string;
    /** Parámetros que se conservan al buscar (tab, filtro elegido…). */
    keep: Record<string, string | undefined>;
  };
  chips?: Array<{ label: string; href: string; active: boolean }>;
  empty?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="space-y-3">
      {(search || chips) && (
        <div className="flex flex-wrap items-center gap-2">
          {search && (
            <form method="get" role="search" className="flex min-w-56 flex-1 gap-2 sm:max-w-sm">
              {Object.entries(search.keep).map(([key, value]) =>
                value ? <input key={key} type="hidden" name={key} value={value} /> : null,
              )}
              <input
                type="search"
                name={search.name}
                defaultValue={search.value}
                placeholder={search.placeholder}
                aria-label={search.label}
                className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm outline-none focus:border-brand-800"
              />
            </form>
          )}
          {chips && (
            <nav aria-label="Filtros" className="flex flex-wrap gap-1.5">
              {chips.map((chip) => (
                <Link
                  key={chip.href}
                  href={chip.href}
                  scroll={false}
                  aria-current={chip.active ? "true" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm ${
                    chip.active
                      ? "border-brand-800 bg-brand-800 text-white"
                      : "border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {chip.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        empty
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-stone-200 bg-[#F6F3EC] text-left">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-stone-500"
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((row) => {
                const href = rowHref?.(row);
                return (
                  <tr key={rowKey(row)} className={href ? "hover:bg-stone-50" : undefined}>
                    {columns.map((col, index) => (
                      <td
                        key={col.key}
                        className={href && !col.plain ? col.className : `px-4 py-3 align-middle ${col.className ?? ""}`}
                      >
                        {href && !col.plain ? (
                          <Link
                            href={href}
                            scroll={false}
                            aria-label={index === 0 ? rowLabel?.(row) : undefined}
                            aria-hidden={index === 0 ? undefined : true}
                            tabIndex={index === 0 ? undefined : -1}
                            className="block min-h-11 px-4 py-3 align-middle outline-none focus-visible:underline"
                          >
                            {col.render(row)}
                          </Link>
                        ) : (
                          col.render(row)
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {footer}
    </div>
  );
}
