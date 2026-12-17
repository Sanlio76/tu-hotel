"use client";

import { useState } from "react";

/**
 * Confirmación única del panel (Paquete 20): toda acción destructiva pide
 * confirmación en dos pasos, en la misma pantalla (sin `window.confirm`). El
 * primer clic pregunta; el segundo confirma. Rojo y con objetivo táctil de
 * 44 px.
 *
 * - `ConfirmSubmit`: dentro de un `<form>`; confirmar envía el formulario.
 * - `ConfirmButton`: sin formulario; confirmar llama a `onConfirm`.
 */
type Shared = {
  /** Texto del primer botón (p. ej. «Dar de baja esta habitación»). */
  label: string;
  /** Pregunta con lo que va a pasar (p. ej. «¿Eliminar a Ana? No se puede deshacer.»). */
  question: string;
  /** Texto del botón que confirma (p. ej. «Sí, dar de baja»). */
  confirmLabel: string;
  /** «link»: texto rojo (pie de un panel); «button»: botón con borde rojo (filas de una lista). */
  look?: "link" | "button";
  /**
   * «md» (defecto): objetivo táctil de 44px. «sm»: fila de lista, mismo tamaño
   * que el resto de acciones de la fila (lenguaje A, 17/12/2026).
   */
  size?: "sm" | "md";
};

const TRIGGER: Record<NonNullable<Shared["look"]>, string> = {
  link: "inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-medium text-red-700 hover:underline disabled:opacity-50",
  button:
    "inline-flex items-center justify-center rounded-lg border border-red-300 bg-white font-semibold text-red-700 transition-colors outline-none hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600/30 disabled:opacity-50",
};

const TRIGGER_SIZE: Record<NonNullable<Shared["size"]>, string> = {
  sm: "px-4 py-2 text-sm",
  md: "min-h-11 px-3 text-sm",
};

function ConfirmFlow({
  label,
  question,
  confirmLabel,
  look = "link",
  size = "md",
  pending = false,
  pendingLabel,
  onConfirm,
}: Shared & { pending?: boolean; pendingLabel?: string; onConfirm?: () => void }) {
  const [asking, setAsking] = useState(false);
  const triggerCls = `${TRIGGER[look]} ${look === "button" ? TRIGGER_SIZE[size] : ""}`;
  if (pending) {
    return (
      <button type="button" disabled className={triggerCls}>
        {pendingLabel ?? label}
      </button>
    );
  }
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={triggerCls}>
        {label}
      </button>
    );
  }
  return (
    <div role="group" aria-label={question} className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3">
      <p className="text-sm text-red-900">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type={onConfirm ? "button" : "submit"}
          onClick={
            onConfirm
              ? () => {
                  setAsking(false);
                  onConfirm();
                }
              : undefined
          }
          className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-600"
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="inline-flex min-h-11 items-center rounded-lg border border-red-200 bg-white px-4 text-sm hover:bg-red-100"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Dentro de un `<form>`: confirmar envía el formulario que lo contiene. */
export function ConfirmSubmit(props: Shared) {
  return <ConfirmFlow {...props} />;
}

/** Sin formulario: confirmar llama a `onConfirm` (p. ej. una acción de servidor en una transición). */
export function ConfirmButton(
  props: Shared & { onConfirm: () => void; pending?: boolean; pendingLabel?: string },
) {
  return <ConfirmFlow {...props} />;
}
