"use client";

import { useState } from "react";

import {
  createOneTimeChargeCode,
  revokeOneTimeChargeCode,
  type CompanionItem,
  type CreatedOneTimeCode,
  type OneTimeCodeItem,
} from "./actions";
import { CopyButton } from "./copy-button";

const TEXT = {
  es: {
    title: "Autorizar un pedido",
    intro: (ttl: number, cap: string | null) =>
      `Compartí un código de 4 dígitos con quien te acompaña: recepción lo usa como tu PIN, pero solo para UN pedido${cap ? ` hasta ${cap}` : ""}, vence en ${ttl} minutos y no muestra tu PIN.`,
    forWho: "¿Para quién?",
    anyone: "Cualquiera de mi grupo",
    unnamed: "Acompañante",
    create: "Generar código",
    creating: "Generando…",
    shownOnce: "Anotalo ahora: no se muestra de nuevo.",
    gotIt: "Ya lo anoté",
    expires: (d: string) => `Vence ${d}`,
    cap: (m: string) => `Hasta ${m}`,
    revoke: "Anular",
    copy: "Copiar código",
    copied: "¡Copiado!",
  },
  en: {
    title: "Authorize an order",
    intro: (ttl: number, cap: string | null) =>
      `Share a 4-digit code with your companion: reception uses it like your PIN, but for ONE order only${cap ? ` up to ${cap}` : ""}, expires in ${ttl} minutes and never shows your PIN.`,
    forWho: "Who is it for?",
    anyone: "Anyone in my group",
    unnamed: "Companion",
    create: "Generate code",
    creating: "Generating…",
    shownOnce: "Write it down now: it won't be shown again.",
    gotIt: "I saved it",
    expires: (d: string) => `Expires ${d}`,
    cap: (m: string) => `Up to ${m}`,
    revoke: "Revoke",
    copy: "Copy code",
    copied: "Copied!",
  },
} as const;

/**
 * UI del titular para autorizar UN pedido de un acompañante sin compartir
 * su PIN (Paquete 26, M7). Solo se monta para el titular y solo si el hotel
 * tiene la función encendida. El código en claro se muestra una sola vez.
 */
export function OneTimeCodeShare({
  token,
  lang,
  ttlMinutes,
  maxCents,
  currency,
  companions,
  initial,
}: {
  token: string;
  lang: "es" | "en";
  ttlMinutes: number;
  maxCents: number | null;
  currency: string;
  companions: CompanionItem[];
  initial: OneTimeCodeItem[];
}) {
  const t = TEXT[lang];
  const [items, setItems] = useState<OneTimeCodeItem[]>(initial);
  const [companionId, setCompanionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<CreatedOneTimeCode | null>(null);

  const money = (cents: number) =>
    (cents / 100).toLocaleString(lang === "en" ? "en-US" : "es-AR", {
      style: "currency",
      currency: currency || "ARS",
    });
  const capText = maxCents != null ? money(maxCents) : null;
  const dateText = (iso: string) =>
    new Date(iso).toLocaleString(lang === "en" ? "en-US" : "es-AR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  async function onCreate() {
    setError(null);
    setBusy(true);
    try {
      const result = await createOneTimeChargeCode(token, companionId || null);
      if (result.error || !result.created) {
        setError(result.error ?? "No se pudo crear el código.");
        return;
      }
      const created = result.created;
      setShown(created);
      setItems((prev) => [
        {
          id: created.id,
          companion_id: created.companion_id,
          companion_label:
            companions.find((c) => c.id === created.companion_id)?.label ?? null,
          max_amount_cents: created.max_amount_cents,
          currency: created.currency,
          expires_at: created.expires_at,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: string) {
    setError(null);
    const result = await revokeOneTimeChargeCode(token, id);
    if (result.error) {
      setError(result.error);
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  return (
    <section
      data-testid="one-time-share"
      className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
    >
      <h2 className="text-lg font-semibold text-[var(--site-primary)]">{t.title}</h2>
      <p className="mt-1 text-sm text-stone-600">{t.intro(ttlMinutes, capText)}</p>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-44 flex-1 text-sm text-stone-700">
          {t.forWho}
          <select
            value={companionId}
            onChange={(e) => setCompanionId(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm outline-none focus:border-[var(--site-primary)]"
          >
            <option value="">{t.anyone}</option>
            {companions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label?.trim() ? c.label : t.unnamed}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onCreate()}
          className="inline-flex min-h-11 items-center rounded-xl bg-[var(--site-primary)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? t.creating : t.create}
        </button>
      </div>

      {shown && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-center">
          <p data-testid="one-time-code-value" className="font-mono text-4xl font-semibold tracking-[0.3em] text-stone-900">
            {shown.code}
          </p>
          <p className="mt-2 text-sm text-amber-900">{t.shownOnce}</p>
          <p className="mt-1 text-xs text-amber-800">
            {t.expires(dateText(shown.expires_at))}
            {shown.max_amount_cents != null && (
              <> · {t.cap(money(shown.max_amount_cents))}</>
            )}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <CopyButton text={shown.code} label={t.copy} copiedLabel={t.copied} />
            <button
              type="button"
              onClick={() => setShown(null)}
              className="inline-flex min-h-11 items-center rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white"
            >
              {t.gotIt}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          data-testid="one-time-error"
          className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-100">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="text-sm text-stone-800">
                <span className="font-medium">
                  {item.companion_label?.trim() ? item.companion_label : t.anyone}
                </span>
                <span className="text-stone-500">
                  {" · "}
                  {t.expires(dateText(item.expires_at))}
                  {item.max_amount_cents != null && <> · {t.cap(money(item.max_amount_cents))}</>}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void onRevoke(item.id)}
                className="inline-flex min-h-11 items-center rounded-xl border border-red-300 px-3 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                {t.revoke}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
