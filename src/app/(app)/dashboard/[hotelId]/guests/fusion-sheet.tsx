"use client";

import { useState, type ReactNode } from "react";

import { BottomSheet } from "@/components/ui/bottom-sheet";

/**
 * Tarjeta «Fusionar con otra ficha» de la ficha del huésped (lámina
 * GueFusionCel): abre la hoja de confirmación antes de fusionar. El
 * formulario (acción `mergeGuest` intacta) llega como `children` armado
 * por la página; acá solo se abre/cierra y se explica la consecuencia.
 */
export function FusionSheet({
  primaryName,
  children,
}: {
  primaryName: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex w-full items-center gap-3 rounded-[var(--gue-radius-card,18px)] border border-[var(--gue-line,#E4E4DF)] bg-[var(--gue-surface,#FFFFFF)] p-4 text-left shadow-sm outline-none transition-colors hover:bg-[var(--gue-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-[var(--gue-ink,#1C2624)]">
            Fusionar con otra ficha
          </span>
          <span className="block text-sm text-[var(--gue-muted,#5C6663)]">
            Si esta persona quedó cargada dos veces
          </span>
        </span>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--gue-accent,#134E48)]">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Fusionar fichas">
        <p className="text-sm leading-relaxed text-[var(--gue-muted,#5C6663)]">
          Las estadías de la otra ficha pasan a{" "}
          <strong className="text-[var(--gue-ink,#1C2624)]">{primaryName}</strong>, sus datos
          completan los que falten y <strong className="text-[var(--gue-ink,#1C2624)]">la otra ficha se elimina</strong>.
        </p>
        <div className="mt-3">{children}</div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-3 flex min-h-[var(--gue-control-h,44px)] w-full items-center justify-center rounded-[var(--gue-radius-btn,12px)] border border-[var(--gue-accent,#134E48)] bg-white px-4 font-semibold text-[var(--gue-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          Volver
        </button>
      </BottomSheet>
    </>
  );
}
