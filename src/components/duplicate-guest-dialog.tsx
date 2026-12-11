import type { ReactNode } from "react";

import type { PossibleDuplicate } from "@/lib/guest-duplicate";

export type DuplicateDialogCandidate = PossibleDuplicate & {
  visits?: number | null;
};

/**
 * Pop-up (overlay renderizado en servidor) cuando los datos cargados coinciden
 * en nombre o teléfono con una ficha existente que tiene otro email: avisa
 * antes de crear una ficha nueva y deja elegir entre usar la existente o
 * crear una nueva de todos modos. Solo se usa en el panel autenticado.
 */
export function DuplicateGuestDialog({
  candidates,
  cancelHref,
  actionsForCandidate,
  footer,
}: {
  candidates: DuplicateDialogCandidate[];
  cancelHref: string;
  actionsForCandidate: (candidate: DuplicateDialogCandidate) => ReactNode;
  footer?: ReactNode;
}) {
  if (candidates.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Posible huésped ya registrado"
        className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-stone-900">
            Posible huésped ya registrado
          </h2>
          <p className="text-sm text-stone-600">
            El nombre o el teléfono cargados coinciden con una ficha existente,
            pero el email es distinto. ¿La persona cambió su email o es otra
            persona? Revisá la ficha detectada y elegí cómo seguir:
          </p>
        </div>

        <ul className="space-y-3">
          {candidates.map((candidate) => (
            <li
              key={candidate.id}
              className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4"
            >
              <p className="font-medium text-stone-900">{candidate.full_name}</p>
              <p className="text-sm text-stone-600">
                {[candidate.email, candidate.phone, candidate.document]
                  .filter(Boolean)
                  .join(" · ") || "Sin datos de contacto"}
              </p>
              <p className="text-xs text-stone-500">
                Coincide: {candidate.reasons.join(" · ")}
                {candidate.visits != null
                  ? ` · ${candidate.visits} estadía${candidate.visits === 1 ? "" : "s"} registrada${candidate.visits === 1 ? "" : "s"}`
                  : ""}
              </p>
              {actionsForCandidate(candidate)}
            </li>
          ))}
        </ul>

        {footer}

        <p className="text-center">
          <a href={cancelHref} className="text-xs text-stone-500 hover:underline">
            Cancelar y seguir editando
          </a>
        </p>
      </div>
    </div>
  );
}
