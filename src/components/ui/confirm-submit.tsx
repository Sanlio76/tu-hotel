"use client";

import { useState } from "react";

/**
 * Botón destructivo con confirmación en dos pasos (Paquete 20): el primer clic
 * pregunta, el segundo envía el formulario que lo contiene. Rojo y con
 * objetivo táctil de 44 px.
 */
export function ConfirmSubmit({
  label,
  question,
  confirmLabel,
}: {
  label: string;
  question: string;
  confirmLabel: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-medium text-red-700 hover:underline"
      >
        {label}
      </button>
    );
  }
  return (
    <div role="group" aria-label={question} className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3">
      <p className="text-sm text-red-900">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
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
