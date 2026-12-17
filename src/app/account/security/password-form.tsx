"use client";

import { useActionState, useEffect, useRef } from "react";

import { changeOwnPassword, type OwnPasswordState } from "./password-actions";

const initial: OwnPasswordState = { error: null, ok: null };

const inputClass = "w-full rounded-lg border border-stone-300 px-3 py-2 text-sm";

/** Cambio de la propia contraseña (D-198): actual + nueva repetida. */
export function OwnPasswordForm() {
  const [state, action, pending] = useActionState(changeOwnPassword, initial);
  const formRef = useRef<HTMLFormElement>(null);

  // Con éxito se vacían los campos: las contraseñas no quedan en la pantalla.
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <section className="rounded-2xl border border-stone-200 bg-white shadow-sm p-6 shadow-sm">
      <h2 className="font-medium text-stone-900">Contraseña</h2>
      <p className="mt-1 text-sm text-stone-600">
        Al cambiarla se cierran tus sesiones en otros equipos; en este seguís adentro.
      </p>
      <form ref={formRef} action={action} className="mt-4 grid max-w-sm gap-3">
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
        {state.error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {state.ok}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {pending ? "Guardando…" : "Cambiar contraseña"}
        </button>
      </form>
    </section>
  );
}
