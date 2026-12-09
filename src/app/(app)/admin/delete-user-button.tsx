"use client";

import { useTransition } from "react";

import { deleteStaffUser } from "./actions";

/**
 * Botón de baja definitiva (admin global). Pide confirmación en el navegador;
 * el permiso se re-verifica en el servidor y la acción queda auditada.
 */
export function DeleteUserButton({
  userId,
  name,
}: {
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
          `¿Eliminar definitivamente a ${label}? Se borra la cuenta y su acceso; las reservas y el historial se conservan. No se puede deshacer.`,
        );
        if (!confirmed) return;
        startTransition(() => {
          deleteStaffUser(userId);
        });
      }}
      className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
    >
      {pending ? "Eliminando…" : "Eliminar usuario"}
    </button>
  );
}
