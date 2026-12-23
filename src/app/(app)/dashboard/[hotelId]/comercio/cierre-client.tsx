"use client";

import { useMemo, useState } from "react";

import { formatMoney } from "@/lib/format";
import { PrintButton } from "@/components/ui/print-button";

function pesos(cents: number): string {
  return formatMoney(cents);
}

export type CierreRow = { key: string; label: string; cents: number };

/**
 * Cierre del día: filtros por medio de pago (chips multi-selección). Solo se
 * muestran los medios elegidos —los demás desaparecen de la lista y de la
 * impresión— y el total suma únicamente los visibles.
 */
export function CierreDia({
  hotelName,
  dateLabel,
  rows,
  voidedCount,
  voidedTotalCents,
}: {
  hotelName: string;
  dateLabel: string;
  rows: CierreRow[];
  voidedCount: number;
  voidedTotalCents: number;
}) {
  const allKeys = useMemo(() => rows.map((r) => r.key), [rows]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(allKeys));

  const visibleRows = rows.filter((r) => selected.has(r.key));
  const total = visibleRows.reduce((acc, r) => acc + r.cents, 0);
  const allSelected = selected.size === rows.length && rows.length > 0;

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const chipClass = (active: boolean) =>
    `inline-flex min-h-[var(--com-control-h,44px)] items-center rounded-full border px-4 text-sm font-bold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
      active
        ? "border-[var(--com-accent,#134E48)] bg-[var(--com-accent,#134E48)] text-white"
        : "border-[var(--com-line,#E4E4DF)] bg-white text-[var(--com-muted,#5C6663)] hover:border-[var(--com-accent,#134E48)] hover:text-[var(--com-ink,#1C2624)]"
    }`;

  return (
    <section
      id="cierre-imprimible"
      className="space-y-4 rounded-[var(--com-radius-card,18px)] border border-[var(--com-line,#E4E4DF)] bg-[var(--com-surface,#FFFFFF)] p-5 shadow-sm"
    >
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #cierre-imprimible, #cierre-imprimible * { visibility: visible; }
          #cierre-imprimible {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            border: none;
            box-shadow: none;
          }
          @page { size: A4; margin: 12mm; }
        }
      `}</style>

      {/* Encabezado solo para la hoja impresa */}
      <div className="hidden text-center print:block">
        <p className="text-base font-bold">{hotelName}</p>
        <p className="mt-1 text-sm font-semibold">Cierre del día</p>
        <p className="text-xs">{dateLabel}</p>
      </div>

      <div className="space-y-1 print:hidden">
        <h2 className="com-display text-xl font-extrabold text-[var(--com-ink,#1C2624)]">Cierre del día</h2>
        <p className="text-sm text-[var(--com-muted,#5C6663)]">
          Totales de hoy ({dateLabel}) por medio de pago. Tocá los medios que
          querés ver: los demás desaparecen y el total suma solo los visibles.
        </p>
      </div>

      <div
        className="flex flex-wrap gap-2 print:hidden"
        role="group"
        aria-label="Filtrar por medio de pago"
      >
        <button
          type="button"
          onClick={() => setSelected(new Set(allKeys))}
          aria-pressed={allSelected}
          className={chipClass(allSelected)}
        >
          Todos
        </button>
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            onClick={() => toggle(row.key)}
            aria-pressed={selected.has(row.key)}
            className={chipClass(selected.has(row.key))}
          >
            {row.label}
          </button>
        ))}
      </div>

      {visibleRows.length === 0 ? (
        <p className="py-3 text-sm text-stone-500 print:hidden" role="alert">
          Sin medios seleccionados: el total es $ 0. Tocá al menos un medio de
          pago arriba.
        </p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {visibleRows.map((row) => (
            <li
              key={row.key}
              className="flex items-center justify-between gap-3 py-2.5 text-sm text-stone-900"
            >
              <span>{row.label}</span>
              <span className="font-medium">{pesos(row.cents)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-end justify-between border-t-2 border-[var(--com-line,#E4E4DF)] pt-3">
        <span className="text-base font-bold text-[var(--com-ink,#1C2624)]">
          Total{allSelected ? "" : " visible"}
        </span>
        <span className="com-display text-2xl font-extrabold tabular-nums text-[var(--com-ink,#1C2624)]">
          {pesos(total)}
        </span>
      </div>
      <p className="text-xs text-stone-500 print:hidden">
        {visibleRows.length === 0
          ? "Sin medios seleccionados: el total es $ 0."
          : allSelected
            ? "Suma de todos los medios de hoy."
            : `Suma visible: ${visibleRows.map((r) => r.label).join(" + ")}`}
      </p>

      <p className="flex items-center justify-between text-sm text-stone-500">
        <span>Anulaciones (no suman)</span>
        <span>
          {voidedCount} · {pesos(voidedTotalCents)}
        </span>
      </p>

      <div className="hidden pt-10 text-center print:block">
        <div className="mx-auto w-56 border-t border-stone-400 pt-1 text-xs">
          Firma
        </div>
      </div>

      <div className="print:hidden">
        <PrintButton label="Imprimir cierre" />
      </div>
    </section>
  );
}
