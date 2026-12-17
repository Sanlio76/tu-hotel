"use client";

import { useRouter } from "next/navigation";

/**
 * Selector de idioma ES/EN (cookie `lang` + refresh). `tone="dark"` es el del
 * encabezado del sitio (texto sobre claro); `tone="light"` va sobre la franja
 * verde de Mi Estadía (píldoras claras, objetivo táctil de 44 px).
 */
export function LanguageSwitcher({
  lang,
  tone = "dark",
}: {
  lang: "es" | "en";
  tone?: "dark" | "light";
}) {
  const router = useRouter();

  function switchLang(next: "es" | "en") {
    document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  const styles =
    tone === "light"
      ? {
          base: "inline-flex min-h-11 items-center justify-center rounded-full px-3 transition-colors",
          active: "bg-white font-semibold text-[var(--site-primary)]",
          idle: "text-white/75 hover:text-white",
        }
      : {
          base: "rounded px-2 py-1",
          active: "font-semibold text-stone-900",
          idle: "text-stone-600 hover:text-stone-900",
        };

  return (
    <nav className="flex items-center gap-1 text-sm" aria-label={lang === "en" ? "Language" : "Idioma"}>
      <button
        type="button"
        onClick={() => switchLang("es")}
        aria-pressed={lang === "es"}
        className={`${styles.base} ${lang === "es" ? styles.active : styles.idle}`}
      >
        ES
      </button>
      <button
        type="button"
        onClick={() => switchLang("en")}
        aria-pressed={lang === "en"}
        className={`${styles.base} ${lang === "en" ? styles.active : styles.idle}`}
      >
        EN
      </button>
    </nav>
  );
}
