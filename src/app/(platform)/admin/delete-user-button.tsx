"use client";

import { useTransition } from "react";

import { ConfirmButton } from "@/components/ui/confirm-submit";

import { deleteStaffUser } from "./actions";

/**
 * Botón de baja definitiva (admin global). Pide confirmación en la misma
 * pantalla (confirmación única del panel); el permiso se re-verifica en el
 * servidor y la acción queda auditada.
 */
export function DeleteUserButton({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const [pending, startTransition] = useTransition();

  const who = name || "este usuario";
  return (
    <ConfirmButton
      look="button"
      label="Eliminar usuario"
      question={`¿Eliminar definitivamente a ${who}? Se borra la cuenta y su acceso; las reservas y el historial se conservan. No se puede deshacer.`}
      confirmLabel="Sí, eliminar"
      pending={pending}
      pendingLabel="Eliminando…"
      onConfirm={() =>
        startTransition(() => {
          deleteStaffUser(userId);
        })
      }
    />
  );
}
