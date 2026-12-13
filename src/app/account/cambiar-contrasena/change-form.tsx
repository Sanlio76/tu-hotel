"use client";

import { useActionState } from "react";

import { changeTemporaryPassword, type ChangePasswordState } from "./actions";

const initial: ChangePasswordState = { error: null };

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changeTemporaryPassword, initial);

  return (
    <form action={action} className="grid gap-3">
      <label className="space-y-1">
        <span className="block text-xs font-medium text-stone-600">Nueva contraseña (mín. 12)</span>
        <input
          name="password"
          type="password"
          required
          minLength={12}
          maxLength={72}
          autoComplete="new-password"
          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
      </label>
      <label className="space-y-1">
        <span className="block text-xs font-medium text-stone-600">Repetila</span>
        <input
          name="passwordConfirm"
          type="password"
          required
          minLength={12}
          maxLength={72}
          autoComplete="new-password"
          className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
      </label>
      {state.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? "Guardando…" : "Guardar contraseña"}
      </button>
    </form>
  );
}
