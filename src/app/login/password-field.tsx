"use client";

import { useState } from "react";

/**
 * Campo de contraseña con botón Mostrar/Ocultar dentro del campo
 * (Paquete 24 login): único estado cliente del campo.
 */
export function PasswordField({
  label,
  placeholder,
  showLabel,
  hideLabel,
  showAriaLabel,
  hideAriaLabel,
  disabled,
}: {
  label: string;
  placeholder?: string;
  showLabel: string;
  hideLabel: string;
  showAriaLabel: string;
  hideAriaLabel: string;
  disabled?: boolean;
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="space-y-1.5">
      <label htmlFor="password" className="text-sm font-bold text-[var(--acc-ink,#1C2624)]">
        {label}
      </label>
      <div className="relative">
        <input
          id="password"
          name="password"
          type={show ? "text" : "password"}
          autoComplete="current-password"
          required
          disabled={disabled}
          placeholder={placeholder}
          className="h-12 w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 pr-24 text-base text-tinta outline-none transition-colors focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 disabled:bg-stone-100"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? hideAriaLabel : showAriaLabel}
          aria-pressed={show}
          disabled={disabled}
          className="absolute right-1 top-1/2 flex min-h-11 -translate-y-1/2 items-center rounded-lg px-3 text-sm font-bold text-[var(--acc-accent,#134E48)] transition-colors hover:bg-brand-50 disabled:opacity-50"
        >
          {show ? hideLabel : showLabel}
        </button>
      </div>
    </div>
  );
}
