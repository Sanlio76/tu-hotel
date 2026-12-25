"use client";

import { useRef, useState } from "react";

import type { CanvasObject } from "@/lib/website";

/**
 * Grilla permanente de posición y tamaño del panel de propiedades: X, Y, Giro
 * en la primera fila y Ancho, Alto en la segunda, sin flechitas de número.
 * El valor se aplica con Enter o al salir del campo **solo si se lo escribió**;
 * un campo vacío o inválido vuelve al anterior, Esc cancela siempre (su blur
 * no aplica lo tipeado) y, si el número se ajusta a un límite, el campo
 * muestra el valor aplicado. Tabular entre campos no desmonta la grilla: cada
 * campo se remonta solo cuando cambia su propio valor (después de aplicar).
 */

type PosiPatch = Partial<Pick<CanvasObject, "x" | "y" | "w" | "h" | "rotation">>;

/** Resuelve lo tipeado contra el valor anterior: vacío/inválido vuelve al anterior; si no, aplica con límites. */
export function resolvePosiCommit(
  text: string,
  previous: number,
  opts?: { min?: number; max?: number },
): number {
  const trimmed = text.trim();
  if (trimmed === "") return previous;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return previous;
  let value = parsed;
  if (opts?.min !== undefined) value = Math.max(opts.min, value);
  if (opts?.max !== undefined) value = Math.min(opts.max, value);
  return value;
}

function PosiField({
  label,
  value,
  disabled,
  min,
  max,
  onCommit,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  min?: number;
  max?: number;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState(() => String(value));
  const dirtyRef = useRef(false);
  const cancelledRef = useRef(false);
  const commit = () => {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    const next = resolvePosiCommit(draft, value, { min, max });
    if (next !== value) onCommit(next);
    else setDraft(String(value));
  };
  return (
    <label className="flex min-w-0 flex-col gap-0.5 text-xs font-medium text-stone-500">
      {label}
      <input
        type="number"
        aria-label={label}
        value={draft}
        disabled={disabled}
        onChange={(e) => {
          dirtyRef.current = true;
          setDraft(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          else if (e.key === "Escape") {
            cancelledRef.current = true;
            dirtyRef.current = false;
            setDraft(String(value));
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="h-9 w-full min-w-0 rounded-lg border border-stone-300 px-1.5 text-xs tabular-nums outline-none focus:border-brand-800 disabled:bg-stone-100 disabled:text-stone-400 [appearance:textfield] [&::-webkit-inner-spin-button]:m-0 [&::-webkit-outer-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
    </label>
  );
}

export function PosiGrid({
  x,
  y,
  w,
  h,
  rotation,
  disabled = false,
  onCommit,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  disabled?: boolean;
  onCommit: (patch: PosiPatch) => void;
}) {
  const fields: Array<{
    label: string;
    value: number;
    min?: number;
    max?: number;
    apply: (v: number) => void;
  }> = [
    { label: "X", value: x, apply: (v) => onCommit({ x: v }) },
    { label: "Y", value: y, apply: (v) => onCommit({ y: v }) },
    {
      label: "Giro",
      value: rotation,
      min: -180,
      max: 180,
      apply: (v) => onCommit({ rotation: v }),
    },
    { label: "Ancho", value: w, min: 24, apply: (v) => onCommit({ w: v }) },
    { label: "Alto", value: h, min: 24, apply: (v) => onCommit({ h: v }) },
  ];
  return (
    <div className="grid grid-cols-3 gap-1.5" aria-label="Posición y tamaño">
      {fields.map((f) => (
        <PosiField
          key={`${f.label}:${f.value}`}
          label={f.label}
          value={f.value}
          min={f.min}
          max={f.max}
          disabled={disabled}
          onCommit={f.apply}
        />
      ))}
    </div>
  );
}
