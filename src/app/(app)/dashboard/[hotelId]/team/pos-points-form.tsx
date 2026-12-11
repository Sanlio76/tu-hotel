"use client";

import { useState } from "react";

/**
 * Puntos de venta donde puede vender este usuario: todos, o solo los
 * elegidos (algunos o uno). La lista se abre al asignar el permiso de venta;
 * sin restricción, el comportamiento es el histórico (todos los puntos).
 */
export function PosPointsForm({
  hotelId,
  membershipId,
  points,
  initialRestricted,
  initialSelected,
  action,
}: {
  hotelId: string;
  membershipId: string;
  points: Array<{ id: string; name: string }>;
  initialRestricted: boolean;
  initialSelected: string[];
  action: (formData: FormData) => Promise<void>;
}) {
  const [mode, setMode] = useState<"all" | "restricted">(
    initialRestricted ? "restricted" : "all",
  );
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initialSelected),
  );

  const noneSelected = mode === "restricted" && selected.size === 0;

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <form
      action={action}
      className="space-y-2 rounded-lg border border-stone-200 p-3"
    >
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="membershipId" value={membershipId} />

      <label className="block text-xs font-medium text-stone-600">
        Puntos de venta para vender
        <select
          name="mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as "all" | "restricted")}
          className="mt-1 w-full max-w-xs rounded-lg border border-stone-300 bg-white px-3 py-2 text-base outline-none focus:border-stone-900 sm:text-sm"
        >
          <option value="all">Todos los puntos de venta</option>
          <option value="restricted">Solo los puntos elegidos</option>
        </select>
      </label>

      {mode === "restricted" && (
        <fieldset className="space-y-1">
          <legend className="sr-only">Puntos asignados</legend>
          {points.map((point) => (
            <label
              key={point.id}
              className="flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                name="pointIds"
                value={point.id}
                checked={selected.has(point.id)}
                onChange={(e) => toggle(point.id, e.target.checked)}
                className="h-4 w-4 accent-brand-800"
              />
              {point.name}
            </label>
          ))}
          {noneSelected && (
            <p className="text-xs text-red-700" role="alert">
              Elegí al menos un punto de venta (o volvé a «Todos»).
            </p>
          )}
        </fieldset>
      )}

      <button
        type="submit"
        disabled={noneSelected}
        className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Guardar puntos de venta
      </button>
    </form>
  );
}
