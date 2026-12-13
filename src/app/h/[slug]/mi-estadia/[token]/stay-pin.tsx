"use client";

import { useActionState } from "react";

import { revealStayPin, type RevealState } from "./actions";

const TEXT = {
  es: {
    title: "Tenés un código de cargo nuevo",
    body: "Recepción reemitió el código para cargar consumos a tu habitación. Se muestra una sola vez: anotalo antes de cerrar.",
    button: "Ver mi código nuevo",
    shown: "Tu código de cargo",
    gone: "El código ya se mostró. Si no lo anotaste, pedí uno nuevo en recepción.",
  },
  en: {
    title: "You have a new room charge code",
    body: "Reception reissued the code to charge purchases to your room. It is shown only once: write it down before closing.",
    button: "Show my new code",
    shown: "Your room charge code",
    gone: "The code was already shown. If you didn't write it down, ask reception for a new one.",
  },
} as const;

export function StayPin({ token, lang }: { token: string; lang: "es" | "en" }) {
  const t = TEXT[lang];
  const [state, action, pending] = useActionState<RevealState, FormData>(revealStayPin, {
    pin: null,
    done: false,
  });

  return (
    <section
      data-testid="stay-pin"
      className="rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm"
    >
      <h2 className="font-semibold text-stone-900">{t.title}</h2>
      {state.pin ? (
        <div className="mt-3">
          <p className="text-xs uppercase tracking-wide text-stone-500">{t.shown}</p>
          <p data-testid="stay-pin-value" className="font-mono text-3xl font-semibold tracking-[0.3em]">
            {state.pin}
          </p>
        </div>
      ) : state.done ? (
        <p className="mt-2 text-sm text-stone-700">{t.gone}</p>
      ) : (
        <form action={action} className="mt-2">
          <p className="text-sm text-stone-700">{t.body}</p>
          <input type="hidden" name="token" value={token} />
          <button
            type="submit"
            disabled={pending}
            className="mt-3 rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t.button}
          </button>
        </form>
      )}
    </section>
  );
}
