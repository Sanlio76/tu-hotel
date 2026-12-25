"use client";

import { useState } from "react";

import type { CanvasObject } from "@/lib/website";

/**
 * Grilla permanente de posición y tamaño del panel de propiedades (Fase 1):
 * X, Y, Giro, Ancho y Alto siempre a la vista, arriba de las pestañas. El
 * número se aplica con Enter o al salir del campo (no en cada tecla), a
 * diferencia de los campos de la pestaña Posición.
 */

type PosiPatch = Partial<Pick<CanvasObject, "x" | "y" | "w" | "h" | "rotation">>;

function PosiField({
  label,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onCommit: (v: number) => void;
}) {
  const [draft, setDraft] = useState(() => String(Math.round(value)));
  const commit = () => {
    const parsed = Number(draft);
    if (Number.isFinite(parsed) && parsed !== value) onCommit(parsed);
    else setDraft(String(Math.round(value)));
  };
  return (
    <label className="flex min-w-0 flex-col gap-0.5 text-xs font-medium text-stone-500">
      {label}
      <input
        type="number"
        aria-label={label}
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className="h-9 w-full min-w-0 rounded-lg border border-stone-300 px-1.5 text-xs tabular-nums outline-none focus:border-brand-800 disabled:bg-stone-100 disabled:text-stone-400"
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
  return (
    <div className="grid grid-cols-3 gap-1.5" aria-label="Posición y tamaño">
      <PosiField label="X" value={x} disabled={disabled} onCommit={(v) => onCommit({ x: v })} />
      <PosiField label="Y" value={y} disabled={disabled} onCommit={(v) => onCommit({ y: v })} />
      <PosiField
        label="Giro"
        value={rotation}
        disabled={disabled}
        onCommit={(v) => onCommit({ rotation: Math.max(-180, Math.min(180, v)) })}
      />
      <PosiField
        label="Ancho"
        value={w}
        disabled={disabled}
        onCommit={(v) => onCommit({ w: Math.max(24, v) })}
      />
      <PosiField
        label="Alto"
        value={h}
        disabled={disabled}
        onCommit={(v) => onCommit({ h: Math.max(24, v) })}
      />
    </div>
  );
}
