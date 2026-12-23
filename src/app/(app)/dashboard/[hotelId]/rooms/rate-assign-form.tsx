"use client";

import { useMemo, useState } from "react";

import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import {
  findRateConflicts,
  formatRateConflicts,
  type RateAssignmentItem,
} from "@/lib/rate-assignment";

import { assignRate } from "../rates/actions";

/**
 * «Aplicar esta tarifa a…» (Paquete 27, paso 1): si alguna habitación o tipo
 * marcado ya usa OTRA tarifa, pide confirmación listando cuáles (una
 * habitación usa UNA tarifa; la segunda aplicación pisaba a la primera en
 * silencio). Sin conflictos, aplica directo como siempre. La asignación en
 * sí la sigue haciendo assign_rate en la base (revalida todo).
 */
export function RateAssignForm({
  hotelId,
  rateId,
  rateName,
  categories,
  rooms,
}: {
  hotelId: string;
  rateId: string;
  rateName: string;
  categories: RateAssignmentItem[];
  rooms: RateAssignmentItem[];
}) {
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);

  const conflicts = useMemo(() => {
    const byId = new Map([...categories, ...rooms].map((item) => [item.id, item]));
    const picked = [...selectedCategoryIds, ...selectedRoomIds]
      .map((id) => byId.get(id))
      .filter((item): item is RateAssignmentItem => Boolean(item));
    return findRateConflicts(picked, rateId);
  }, [categories, rooms, selectedCategoryIds, selectedRoomIds, rateId]);

  const toggle = (setter: (fn: (prev: string[]) => string[]) => void, id: string) =>
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <form action={assignRate} className="space-y-3">
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="rateId" value={rateId} />
      {categories.length > 0 && (
        <fieldset>
          <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Tipos de habitación</legend>
          <div className="mt-1 flex flex-wrap gap-x-4">
            {categories.map((c) => (
              <label key={c.id} className="inline-flex min-h-11 items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  name="categoryIds"
                  value={c.id}
                  checked={selectedCategoryIds.includes(c.id)}
                  onChange={() => toggle(setSelectedCategoryIds, c.id)}
                />
                {c.label}
                {c.currentRateId === rateId && (
                  <span className="text-xs text-stone-400">(ya la usa)</span>
                )}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {rooms.length > 0 && (
        <fieldset>
          <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Habitaciones (tarifa propia)</legend>
          <div className="mt-1 flex max-h-40 flex-wrap gap-x-4 overflow-y-auto">
            {rooms.map((r) => (
              <label key={r.id} className="inline-flex min-h-11 items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  name="roomIds"
                  value={r.id}
                  aria-label={`Habitación ${r.label}`}
                  checked={selectedRoomIds.includes(r.id)}
                  onChange={() => toggle(setSelectedRoomIds, r.id)}
                />
                {r.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {conflicts.length > 0 ? (
        <ConfirmSubmit
          label="Aplicar a lo marcado"
          question={formatRateConflicts(conflicts, rateName)}
          confirmLabel="Sí, aplicar igual"
          look="button"
        />
      ) : (
        <button
          type="submit"
          className="inline-flex min-h-[var(--alo-control-h,44px)] items-center rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-accent,#134E48)] bg-white px-4 text-sm font-bold text-[var(--alo-accent,#134E48)] transition-colors hover:bg-[var(--alo-accent-soft,#E7EFED)]"
        >
          Aplicar a lo marcado
        </button>
      )}
    </form>
  );
}
