"use client";

import { useState } from "react";

/** Copia el enlace público de check-in de una reserva (para enviárselo al huésped). */
export function CopyCheckinLink({
  path,
  label = "Copiar enlace de check-in",
}: {
  path: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(
            `${window.location.origin}${path}`,
          );
          setCopied(true);
        } catch {
          setCopied(false);
        }
      }}
      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
    >
      {copied ? "¡Copiado!" : label}
    </button>
  );
}
