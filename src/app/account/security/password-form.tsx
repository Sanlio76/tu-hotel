"use client";

import { useActionState, useEffect, useRef } from "react";

import { changeOwnPassword, type OwnPasswordState } from "./password-actions";

const initial: OwnPasswordState = { error: null, ok: null };

const inputClass =
  "min-h-[var(--acc-control-h,44px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--acc-ink,#1C2624)] outline-none focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";

/** Cambio de la propia contraseña (D-198): actual + nueva repetida. */
export function OwnPasswordForm() {
  const [state, action, pending] = useActionState(changeOwnPassword, initial);
  const formRef = useRef<HTMLFormElement>(null);

  // Con éxito se vacían los campos: las contraseñas no quedan en la pantalla.
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <section className="rounded-[var(--acc-radius-card,18px)] border border-[var(--acc-line,#E4E4DF)] bg-[var(--acc-surface,#FFFFFF)] p-5 shadow-sm">
      <h2 className="acc-display text-xl font-extrabold text-[var(--acc-ink,#1C2624)]">Contraseña</h2>
      <form ref={formRef} action={action} className="mt-4 grid gap-3">
        <label className="space-y-1">
          <span className="block text-xs font-medium text-stone-600">Contraseña actual</span>
          <input
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
            className={inputClass}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-medium text-stone-600">Nueva contraseña (mín. 12)</span>
          <input
            name="password"
            type="password"
            required
            minLength={12}
            maxLength={72}
            autoComplete="new-password"
            className={inputClass}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-medium text-stone-600">Repetí la nueva</span>
          <input
            name="passwordConfirm"
            type="password"
            required
            minLength={12}
            maxLength={72}
            autoComplete="new-password"
            className={inputClass}
          />
        </label>
        <p className="text-xs text-[var(--acc-muted,#5C6663)]">
          Al cambiarla se cierran tus sesiones en otros equipos; en este seguís adentro.
        </p>
        {state.error && (
          <p
            role="alert"
            className="rounded-[var(--acc-radius-btn-lg,16px)] bg-[#FDECEA] px-4 py-3 text-sm font-bold text-red-900"
          >
            {state.error}
          </p>
        )}
        {state.ok && (
          <p
            role="status"
            className="rounded-[var(--acc-radius-btn-lg,16px)] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {state.ok}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="min-h-[var(--acc-primary-h,56px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] bg-[var(--acc-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-60"
        >
          {pending ? "Guardando…" : "Cambiar contraseña"}
        </button>
      </form>
    </section>
  );
}
