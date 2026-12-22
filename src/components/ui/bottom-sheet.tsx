"use client";

import { useEffect, type ReactNode } from "react";

/**
 * Ventana inferior (bottom sheet) para acciones rápidas en celular:
 * fondo que cierra al tocarlo, `Escape` para cerrar y botón visible de
 * cierre. El contenido lo pone cada pantalla; sin `open` no monta nada.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[var(--rec-radius-card,18px)] bg-[var(--rec-surface,#FFFFFF)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="rec-display text-lg font-extrabold text-[var(--rec-ink,#1C2624)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid min-h-[var(--rec-control-h,44px)] min-w-[var(--rec-control-h,44px)] place-items-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
