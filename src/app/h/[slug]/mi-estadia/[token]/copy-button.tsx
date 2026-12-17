"use client";

import { useState } from "react";

/** Botón «Copiar clave» del bloque wifi del portal: copia al portapapeles. */
export function CopyButton({
  text,
  label,
  copiedLabel,
}: {
  text: string;
  label: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={() => void copiar()}
      className="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-[var(--site-primary)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90"
    >
      {copied ? copiedLabel : label}
    </button>
  );
}
