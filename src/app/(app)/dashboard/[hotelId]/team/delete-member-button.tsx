"use client";

import { useTransition } from "react";

import { ConfirmButton } from "@/components/ui/confirm-submit";

import { deleteTeamMember } from "./actions";

/**
 * Botón de baja definitiva (admin de hotel). Pide confirmación en la misma
 * pantalla (confirmación única del panel); solo afecta a SU hotel (si el
 * usuario pertenece a otros, solo se lo quita de este). El permiso se
 * re-verifica en el servidor y la base.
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

  const who = name || "este usuario";
  return (
    <ConfirmButton
      look="button"
      label="Eliminar"
      question={`¿Eliminar a ${who} de este hotel? Si no pertenece a otros hoteles, también se borra la cuenta. No se puede deshacer.`}
      confirmLabel="Sí, eliminar"
      pending={pending}
      pendingLabel="Eliminando…"
      onConfirm={() =>
        startTransition(() => {
          deleteTeamMember(hotelId, userId);
        })
      }
    />
  );
}
