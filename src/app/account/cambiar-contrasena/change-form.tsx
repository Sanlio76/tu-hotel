"use client";

import { useActionState } from "react";

import { changeTemporaryPassword, type ChangePasswordState } from "./actions";

const initial: ChangePasswordState = { error: null };

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changeTemporaryPassword, initial);

  return (
    <form action={action} className="grid gap-3">
      <label className="space-y-1">
        <span className="block text-xs font-bold text-[var(--acc-muted,#5C6663)]">
          Contraseña nueva (mín. 12)
        </span>
        <input
          name="password"
          type="password"
          required
          minLength={12}
          maxLength={72}
          autoComplete="new-password"
          className="min-h-[var(--acc-control-h,44px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--acc-ink,#1C2624)] outline-none focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm"
        />
      </label>
      <label className="space-y-1">
        <span className="block text-xs font-bold text-[var(--acc-muted,#5C6663)]">Repetir contraseña</span>
        <input
          name="passwordConfirm"
          type="password"
          required
          minLength={12}
          maxLength={72}
          autoComplete="new-password"
          className="min-h-[var(--acc-control-h,44px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] border border-[var(--acc-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--acc-ink,#1C2624)] outline-none focus:border-[var(--acc-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm"
        />
      </label>
      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--acc-radius-btn-lg,16px)] bg-[#FDECEA] px-4 py-3 text-sm font-bold text-red-900"
        >
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="min-h-[var(--acc-primary-h,56px)] w-full rounded-[var(--acc-radius-btn-lg,16px)] bg-[var(--acc-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-60 sm:justify-self-start sm:px-6"
      >
        {pending ? "Guardando…" : "Guardar contraseña"}
      </button>
    </form>
  );
}
