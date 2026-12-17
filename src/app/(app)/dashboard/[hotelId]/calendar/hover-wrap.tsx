"use client";

import { useState, type ReactNode } from "react";

/**
 * Resaltado de fila y columna al pasar el mouse sobre la grilla:
 * la fila por CSS (.cal-row:hover) y la columna por dataset + estilo generado.
 */
export function CalendarHover({ children }: { children: ReactNode }) {
  const [col, setCol] = useState<number | null>(null);

  return (
    <div
      className="max-h-[70vh] overflow-auto rounded-2xl border border-stone-200 bg-white shadow-sm [&_.cal-row:hover>td]:!bg-brand-100/50"
      onMouseOver={(e) => {
        const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-col]");
        setCol(cell ? Number(cell.dataset.col) : null);
      }}
      onMouseLeave={() => setCol(null)}
    >
      {col !== null && (
        <style>{`td[data-col="${col}"], th[data-col="${col}"] { background-color: rgba(31, 84, 58, 0.10) !important; }`}</style>
      )}
      {children}
    </div>
  );
}
