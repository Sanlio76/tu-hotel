"use client";

import { useState, type ReactNode } from "react";

import { BottomSheet } from "@/components/ui/bottom-sheet";

/**
 * Botón «⋯» de cada reserva de la lista (lámina ResAccionesCel): abre la
 * hoja inferior con las acciones de esa reserva (detalle de cuenta,
 * check-in en Recepción, no-show, reseña, cancelar y check-out). El
 * contenido lo arma la página (formularios de servidor intactos); este
 * componente solo abre/cierra.
 */
export function BookingActionsSheet({
  bookingCode,
  guestName,
  subtitle,
  children,
}: {
  bookingCode: string;
  guestName: string;
  subtitle: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Acciones de la reserva ${bookingCode}`}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] text-[var(--res-ink,#1C2624)] outline-none transition-colors hover:bg-[var(--res-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={guestName}>
        <p className="text-sm text-[var(--res-muted,#5C6663)]">{subtitle}</p>
        <div className="mt-2">{children}</div>
      </BottomSheet>
    </>
  );
}
