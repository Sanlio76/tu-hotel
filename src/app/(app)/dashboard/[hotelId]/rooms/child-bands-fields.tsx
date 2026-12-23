"use client";

import { useState } from "react";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

import { CHILD_CHARGES, MAX_CHILD_AGE, validateChildBands, type ChildAgeBand, type ChildCharge } from "@/lib/occupancy";

type Row = { min: string; max: string; charge: ChildCharge; night: string };

/**
 * Tramos de edad de menores (Paquete 23): de 0 a 17 años, cada uno gratis,
 * con monto fijo por noche o como adulto. Sin filas = los menores no cambian
 * el precio.
 */
export function ChildBandsFields({ initial }: { initial: ChildAgeBand[] }) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial.map((b) => ({
      min: String(b.min_age),
      max: String(b.max_age),
      charge: b.charge,
      night: b.night_cents != null ? String(b.night_cents / 100) : "",
    })),
  );

  const bands: ChildAgeBand[] = rows.map((r) => ({
    min_age: Number(r.min),
    max_age: Number(r.max),
    charge: r.charge,
    night_cents: r.charge === "fixed" ? (r.night.trim() === "" ? null : Math.round(Number(r.night) * 100)) : null,
  }));
  const problem = validateChildBands(bands);

  const update = (i: number, patch: Partial<Row>) =>
    setRows((current) => current.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () =>
    setRows((current) => {
      const next = current.length === 0 ? 0 : Math.min(MAX_CHILD_AGE, (Number(current[current.length - 1].max) || 0) + 1);
      return [...current, { min: String(next), max: String(MAX_CHILD_AGE), charge: "free", night: "" }];
    });

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="text-sm text-stone-600">Sin tramos: los menores no cambian el precio.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap items-end gap-2 rounded-lg border border-stone-200 p-2">
              <label className="text-xs text-stone-600">
                Desde (años)
                <input
                  name="bandMin"
                  type="number"
                  min={0}
                  max={MAX_CHILD_AGE}
                  value={r.min}
                  onChange={(e) => update(i, { min: e.target.value })}
                  className={`${inputClass} mt-1 w-20`}
                />
              </label>
              <label className="text-xs text-stone-600">
                Hasta (años)
                <input
                  name="bandMax"
                  type="number"
                  min={0}
                  max={MAX_CHILD_AGE}
                  value={r.max}
                  onChange={(e) => update(i, { max: e.target.value })}
                  className={`${inputClass} mt-1 w-20`}
                />
              </label>
              <label className="text-xs text-stone-600">
                Cómo cobra
                <select
                  name="bandCharge"
                  value={r.charge}
                  onChange={(e) => update(i, { charge: e.target.value as ChildCharge })}
                  className={`${inputClass} mt-1`}
                >
                  {CHILD_CHARGES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-stone-600" hidden={r.charge !== "fixed"}>
                Por noche ($)
                <input
                  name="bandNight"
                  type="number"
                  min="0"
                  step="0.01"
                  value={r.night}
                  onChange={(e) => update(i, { night: e.target.value })}
                  className={`${inputClass} mt-1 w-28`}
                />
              </label>
              <button
                type="button"
                onClick={() => setRows((current) => current.filter((_, j) => j !== i))}
                aria-label={`Quitar tramo de edad ${i + 1}`}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={addRow}
        className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-medium hover:bg-stone-100"
      >
        + Agregar tramo de edad
      </button>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
    </div>
  );
}
