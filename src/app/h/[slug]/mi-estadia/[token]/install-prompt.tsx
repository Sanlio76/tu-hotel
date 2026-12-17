"use client";

import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

const TEXT = {
  es: {
    title: "Instalá tu estadía en el inicio",
    body: "Accedé a tu portal sin buscar el enlace en el chat: queda como una app en tu pantalla, solo para esta estadía.",
    button: "Instalar mi estadía",
    iosHint: "En iPhone: tocá Compartir y luego «Agregar a pantalla de inicio».",
  },
  en: {
    title: "Install your stay on the home screen",
    body: "Open your portal without hunting for the link in chat: it stays as an app on your screen, just for this stay.",
    button: "Install my stay",
    iosHint: "On iPhone: tap Share, then “Add to Home Screen”.",
  },
} as const;

/**
 * Invita a instalar este portal de estadía (manifiesto acotado por token):
 * en Chrome/Android dispara el prompt nativo; en iOS Safari muestra la guía
 * manual. Si ya está instalada (standalone), no se muestra nada.
 */
export function InstallStayPrompt({ lang }: { lang: "es" | "en" }) {
  const t = TEXT[lang];
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(
    () =>
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true),
  );
  const [isIos] = useState(
    () =>
      typeof window !== "undefined" &&
      (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)),
  );

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;
  if (!deferred && !isIos) return null;

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-[var(--site-primary)]">{t.title}</h2>
      <p className="mt-2 text-sm text-stone-700">{t.body}</p>
      {deferred ? (
        <button
          type="button"
          onClick={async () => {
            await deferred.prompt();
            const choice = await deferred.userChoice;
            if (choice.outcome === "accepted") setInstalled(true);
            setDeferred(null);
          }}
          className="mt-3 rounded-lg bg-[var(--site-primary)] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          {t.button}
        </button>
      ) : (
        <p className="mt-2 text-sm text-stone-600">{t.iosHint}</p>
      )}
    </section>
  );
}
