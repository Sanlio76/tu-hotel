import type { ReactNode } from "react";

export type DataColumn<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
};

/**
 * Tabla simple: en escritorio, tabla con encabezado; en celular, tarjetas
 * apiladas con etiqueta por campo. Ambas versiones conviven en el DOM
 * (alternancia por CSS), así que los ids de fila no deben repetirse:
 * esta tabla no emite ids por fila.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
}: {
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
}) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 bg-stone-50 text-left">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-stone-500"
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3 align-top">
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm sm:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)} className="space-y-1.5 px-4 py-3">
            {columns.map((col) => (
              <div key={col.key} className="flex items-start justify-between gap-3 text-sm">
                <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-stone-500">
                  {col.label}
                </span>
                <span className="text-right">{col.render(row)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}
