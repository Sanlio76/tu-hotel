"use client";

import { useRouter } from "next/navigation";

export function LanguageSwitcher({ lang }: { lang: "es" | "en" }) {
  const router = useRouter();

  function switchLang(next: "es" | "en") {
    document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  return (
    <nav className="flex items-center gap-1 text-sm">
      <button
        type="button"
        onClick={() => switchLang("es")}
        className={`rounded px-2 py-1 ${lang === "es" ? "font-semibold text-stone-900" : "text-stone-500 hover:text-stone-900"}`}
      >
        ES
      </button>
      <button
        type="button"
        onClick={() => switchLang("en")}
        className={`rounded px-2 py-1 ${lang === "en" ? "font-semibold text-stone-900" : "text-stone-500 hover:text-stone-900"}`}
      >
        EN
      </button>
    </nav>
  );
}
