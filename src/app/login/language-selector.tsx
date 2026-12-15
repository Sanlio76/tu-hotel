"use client";

import { useRouter } from "next/navigation";

/** Selector ES/EN del login: guarda la elección en la cookie `lang` del proyecto. */
export function LanguageSelector({ lang }: { lang: "es" | "en" }) {
  const router = useRouter();

  function switchLang(next: "es" | "en") {
    document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  const base =
    "flex min-h-11 items-center rounded-full px-3.5 text-sm font-semibold transition-colors";
  return (
    <div
      role="group"
      aria-label="Idioma / Language"
      className="flex items-center gap-1 rounded-full border border-stone-300 bg-white p-1"
    >
      <button
        type="button"
        onClick={() => switchLang("es")}
        aria-pressed={lang === "es"}
        className={`${base} ${lang === "es" ? "bg-brand-800 text-white" : "text-stone-600 hover:text-tinta"}`}
      >
        ES
      </button>
      <button
        type="button"
        onClick={() => switchLang("en")}
        aria-pressed={lang === "en"}
        className={`${base} ${lang === "en" ? "bg-brand-800 text-white" : "text-stone-600 hover:text-tinta"}`}
      >
        EN
      </button>
    </div>
  );
}
