"use client";

import { useState } from "react";

import { Field } from "@/components/ui/field";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

/**
 * Nombre de la tarifa con aviso suave (Paquete 27, paso 1): si el nombre
 * sugiere una tarifa de día específico («…semana» / «fin de…») y ya existe
 * otra tarifa parecida, sugiere completar la de fin de semana en la
 * existente en vez de crear una segunda (una habitación usa una sola
 * tarifa; la segunda aplicación pisa a la primera). No bloquea el alta.
 */
export function RateNameInput({
  defaultValue,
  existingNames,
}: {
  defaultValue?: string;
  /** Nombres de las demás tarifas del hotel (sin la que se está editando). */
  existingNames: string[];
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  const esDeDiaEspecifico = (name: string) => /semana|fin de/i.test(name);
  const parecida = esDeDiaEspecifico(value)
    ? existingNames.find(
        (name) =>
          esDeDiaEspecifico(name) &&
          name.trim().toLowerCase() !== value.trim().toLowerCase(),
      )
    : undefined;

  return (
    <Field label="Nombre" required>
      <input
        name="name"
        required
        minLength={2}
        maxLength={80}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className={inputClass}
      />
      {parecida && (
        <span
          role="note"
          className="mt-1 block rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900"
        >
          Ya tenés una tarifa parecida («{parecida}»). Tip: completá el precio de fin de
          semana en esa tarifa en vez de crear una nueva — cada habitación usa una sola
          tarifa y la segunda reemplaza a la primera.
        </span>
      )}
    </Field>
  );
}
