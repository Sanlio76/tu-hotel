"use client";

import { useTransition } from "react";

import { deleteTeamMember } from "./actions";

/**
 * Botón de baja definitiva (admin de hotel). Pide confirmación en el navegador;
 * solo afecta a SU hotel (si el usuario pertenece a otros, solo se lo quita de
 * este). El permiso se re-verifica en el servidor y la base.
 */
export function DeleteMemberButton({
  hotelId,
  userId,
  name,
}: {
  hotelId: string;
  userId: string;
  name: string;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        const label = name || "este usuario";
        const confirmed = window.confirm(
          `¿Eliminar a ${label} de este hotel? Si no pertenece a otros hoteles, también se borra la cuenta. No se puede deshacer.`,
        );
        if (!confirmed) return;
        startTransition(() => {
          deleteTeamMember(hotelId, userId);
        });
      }}
      className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
    >
      {pending ? "Eliminando…" : "Eliminar"}
    </button>
  );
}
