import type { ReactNode } from "react";

/**
 * Campo de formulario con etiqueta siempre visible, ayuda y error.
 * Nunca usar solo el placeholder como etiqueta.
 */
export function Field({
  label,
  htmlFor,
  help,
  error,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  help?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1 text-sm text-stone-700">
      <span className="font-medium">
        {label}
        {required ? <span className="text-red-600"> *</span> : null}
      </span>
      {children}
      {help && !error ? (
        <span className="text-xs text-stone-500">{help}</span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs font-medium text-red-700">
          {error}
        </span>
      ) : null}
    </label>
  );
}

/** Clase estándar para inputs/selects/textarea de los paneles. */
export const inputClass =
  "w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900 disabled:bg-stone-100";
