"use client";

import { useState } from "react";

import { createPortalCompanion, revokePortalCompanion, type CompanionItem } from "./actions";

const TEXT = {
  es: {
    title: "Compartir con mi grupo",
    intro: "Estas personas ven la información, pero no tu PIN.",
    namePlaceholder: "Nombre opcional (ej. Mamá)",
    create: "Crear enlace",
    share: "Compartir",
    copy: "Copiar",
    copied: "¡Copiada!",
    revoke: "Revocar",
    expires: (d: string) => `Vence el ${d}`,
    creating: "Creando…",
  },
  en: {
    title: "Share with my group",
    intro: "These people can see the information, but not your PIN.",
    namePlaceholder: "Optional name (e.g. Mom)",
    create: "Create link",
    share: "Share",
    copy: "Copy",
    copied: "Copied!",
    revoke: "Revoke",
    expires: (d: string) => `Expires ${d}`,
    creating: "Creating…",
  },
} as const;

/**
 * UI del titular para compartir el portal con acompañantes (Paquete 26, M6):
 * crea enlaces con nombre opcional, los comparte (Web Share / WhatsApp /
 * copiar) y los revoca uno por uno. Solo se monta para el titular.
 */
export function CompanionShare({
  token,
  slug,
  lang,
  initial,
}: {
  token: string;
  slug: string;
  lang: "es" | "en";
  initial: CompanionItem[];
}) {
  const t = TEXT[lang];
  const [items, setItems] = useState<CompanionItem[]>(initial);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const pathOf = (item: CompanionItem) => `/h/${slug}/mi-estadia/${item.token}`;
  const urlOf = (item: CompanionItem) => `${window.location.origin}${pathOf(item)}`;

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await createPortalCompanion(token, label.trim() || null);
      if (result.error || !result.companion) {
        setError(result.error ?? "No se pudo crear el enlace.");
        return;
      }
      setItems((prev) => [...prev, result.companion!]);
      setLabel("");
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: string) {
    setError(null);
    const result = await revokePortalCompanion(token, id);
    if (result.error) {
      setError(result.error);
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  async function onShare(item: CompanionItem) {
    const url = urlOf(item);
    const shareData = { title: t.title, text: t.intro, url };
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // Cancelado o no soportado: seguimos con WhatsApp/copiar.
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${t.intro} ${url}`)}`, "_blank");
  }

  async function onCopy(item: CompanionItem) {
    try {
      await navigator.clipboard.writeText(urlOf(item));
    } catch {
      const ta = document.createElement("textarea");
      ta.value = urlOf(item);
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2000);
  }

  const dateFmt = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

  return (
    <section data-testid="companions-share" className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-[var(--site-primary)]">{t.title}</h2>
      <p className="mt-1 text-sm text-stone-600">{t.intro}</p>

      <form onSubmit={(e) => void onCreate(e)} className="mt-3 flex flex-wrap gap-2">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t.namePlaceholder}
          maxLength={60}
          aria-label={t.namePlaceholder}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm outline-none focus:border-[var(--site-primary)]"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-11 items-center rounded-xl bg-[var(--site-primary)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? t.creating : t.create}
        </button>
      </form>

      {error && (
        <p role="alert" data-testid="companions-error" className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-3 divide-y divide-stone-100">
          {items.map((item) => (
            <li key={item.id} className="py-3">
              <p className="text-sm font-medium text-stone-900">
                {item.label?.trim() ? item.label : "—"}
                <span className="ml-2 text-xs font-normal text-stone-500">
                  {t.expires(dateFmt(item.expires_at))}
                </span>
              </p>
              <p className="mt-1 break-all text-xs text-stone-500">{pathOf(item)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void onShare(item)}
                  className="inline-flex min-h-11 items-center rounded-xl bg-[var(--site-primary)] px-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  {t.share}
                </button>
                <button
                  type="button"
                  onClick={() => void onCopy(item)}
                  className="inline-flex min-h-11 items-center rounded-xl border border-stone-300 px-3 text-sm font-medium text-stone-700 hover:bg-stone-50"
                >
                  {copiedId === item.id ? t.copied : t.copy}
                </button>
                <button
                  type="button"
                  onClick={() => void onRevoke(item.id)}
                  className="inline-flex min-h-11 items-center rounded-xl border border-red-300 px-3 text-sm font-medium text-red-700 hover:bg-red-50"
                >
                  {t.revoke}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
