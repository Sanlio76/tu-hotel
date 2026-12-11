"use client";

import { useMemo, useState } from "react";

import { PrintButton } from "@/components/ui/print-button";

function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

export type CierreRow = { key: string; label: string; cents: number };

const CARD_KEYS = ["debit", "credit"];

/**
 * Cierre del día: lista en columna por medio de pago con selección para
 * sumar solo los elegidos (ej. tarjeta + QR + cargado a habitación), total
 * en vivo e impresión limpia que contiene solo este resumen.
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
  const [selected, setSelected] = useState<string[]>(allKeys);

  const selectedRows = rows.filter((r) => selected.includes(r.key));
  const total = selectedRows.reduce((acc, r) => acc + r.cents, 0);
  const allSelected = selected.length === rows.length;

  function toggle(key: string, checked: boolean) {
    setSelected((prev) =>
      checked ? [...prev, key] : prev.filter((k) => k !== key),
    );
  }

  function preset(name: "todos" | "tarjetas" | "cargados") {
    if (name === "todos") setSelected(allKeys);
    else if (name === "tarjetas")
      setSelected(allKeys.filter((k) => CARD_KEYS.includes(k)));
    else setSelected(allKeys.filter((k) => k === "charged"));
  }

  return (
    <section
      id="cierre-imprimible"
      className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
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
        <h2 className="text-base font-semibold text-stone-900">Cierre del día</h2>
        <p className="text-sm text-stone-600">
          Totales de hoy ({dateLabel}) por medio de pago. Tildá los medios que
          querés sumar y el total se recalcula en el momento.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 print:hidden">
        <button
          type="button"
          onClick={() => preset("todos")}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100"
        >
          Todos
        </button>
        <button
          type="button"
          onClick={() => preset("tarjetas")}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100"
        >
          Solo tarjetas
        </button>
        <button
          type="button"
          onClick={() => preset("cargados")}
          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100"
        >
          Solo cargados a habitación
        </button>
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-stone-700 print:hidden">
          Incluir en el total
        </legend>
        <ul className="mt-2 divide-y divide-stone-100">
          {rows.map((row) => {
            const checked = selected.includes(row.key);
            return (
              <li
                key={row.key}
                className={`flex items-center justify-between gap-3 py-2.5 text-sm ${
                  checked ? "text-stone-900" : "text-stone-400"
                }`}
              >
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => toggle(row.key, e.target.checked)}
                    className="h-4 w-4 accent-stone-900 print:hidden"
                  />
                  <span>{row.label}</span>
                </label>
                <span className="font-medium">{pesos(row.cents)}</span>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div className="flex items-center justify-between border-t-2 border-stone-200 pt-3">
        <span className="text-base font-semibold">
          Total{allSelected ? "" : " seleccionado"}
        </span>
        <span className="text-lg font-bold">{pesos(total)}</span>
      </div>
      <p className="text-xs text-stone-500 print:hidden">
        {selectedRows.length === 0
          ? "Sin medios seleccionados: el total es $ 0. Tildá al menos uno."
          : allSelected
            ? "Suma de todos los medios de hoy."
            : `Suma: ${selectedRows.map((r) => r.label).join(" + ")}`}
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
