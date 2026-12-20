"use client";

import { useActionState, useState } from "react";

import { formatGuestPinLastRenewal } from "@/lib/guest-pin-renewal";

import { renewStayPin, revealStayPin, type RenewState, type RevealState } from "./actions";

const TEXT = {
  es: {
    title: "Tu PIN de consumos",
    body: "Es el código para cargar consumos a tu habitación. Se muestra una sola vez: anotalo antes de cerrar.",
    button: "Ver mi código",
    shown: "Tu PIN de consumos",
    note: "Anotalo: se muestra una sola vez.",
    gone: "El código ya se mostró. Si no lo anotaste, pedí uno nuevo en recepción.",
  },
  en: {
    title: "Your room charge PIN",
    body: "This is the code to charge purchases to your room. It is shown only once: write it down before closing.",
    button: "Show my code",
    shown: "Your room charge PIN",
    note: "Write it down: it is shown only once.",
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
      className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
    >
      <h2 className="text-lg font-semibold text-[var(--site-primary)]">{t.title}</h2>
      {state.pin ? (
        <div className="mt-3">
          <p data-testid="stay-pin-value" className="text-4xl font-bold tracking-[0.3em] text-stone-900">
            {state.pin}
          </p>
          <p className="mt-2 text-sm text-red-700">{t.note}</p>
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
            className="mt-3 rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t.button}
          </button>
        </form>
      )}
    </section>
  );
}

const RENEW_TEXT = {
  es: {
    renew: "Renovar mi código",
    confirmBody: "Se genera un código nuevo y el anterior deja de funcionar. ¿Seguimos?",
    confirmYes: "Sí, generar uno nuevo",
    cancel: "Cancelar",
    shown: "Tu código nuevo",
    note: "Anotalo: no se vuelve a mostrar.",
  },
  en: {
    renew: "Renew my code",
    confirmBody: "A new code will be generated and the previous one will stop working. Continue?",
    confirmYes: "Yes, generate a new one",
    cancel: "Cancel",
    shown: "Your new code",
    note: "Write it down: it will not be shown again.",
  },
} as const;

/** Renovación del código de cargo por el propio huésped (0146), con confirmación en línea. */
export function RenewPinButton({
  token,
  lang,
  lastRenewedAt,
  timezone,
}: {
  token: string;
  lang: "es" | "en";
  lastRenewedAt?: string | null;
  timezone?: string;
}) {
  const lastRenewalLabel = formatGuestPinLastRenewal(
    lastRenewedAt,
    timezone ?? "America/Argentina/Buenos_Aires",
    lang,
  );
  const t = RENEW_TEXT[lang];
  const [state, action, pending] = useActionState<RenewState, FormData>(renewStayPin, {
    pin: null,
    error: null,
    done: false,
  });
  const [confirming, setConfirming] = useState(false);

  if (state.pin) {
    return (
      <div className="mt-3">
        <p className="text-xs uppercase tracking-wide text-stone-500">{t.shown}</p>
        <p data-testid="stay-pin-value" className="text-4xl font-bold tracking-[0.3em] text-stone-900">
          {state.pin}
        </p>
        <p className="mt-2 text-sm text-red-700">{t.note}</p>
      </div>
    );
  }

  return (
    <div className="mt-3">
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-lg border border-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-[var(--site-primary)] transition-opacity hover:opacity-80"
        >
          {t.renew}
        </button>
      ) : (
        <form action={action}>
          <p className="text-sm text-stone-700">{t.confirmBody}</p>
          <input type="hidden" name="token" value={token} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {t.confirmYes}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-stone-600"
            >
              {t.cancel}
            </button>
          </div>
        </form>
      )}
      {lastRenewalLabel && (
        <p className="mt-2 text-xs text-stone-500" data-testid="guest-pin-last-renewal">
          {lastRenewalLabel}
        </p>
      )}
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
    </div>
  );
}
