"use client";

import { useState } from "react";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";

/** Archivar pide confirmación (hoja inferior); el envío sigue siendo el form de siempre. */
export function ArchiveEventButton({
  eventId,
  action,
}: {
  eventId: string;
  action: (formData: FormData) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Archivar
      </Button>

      <BottomSheet open={open} onClose={() => setOpen(false)} title="¿Archivar el evento?">
        <p className="text-sm text-[var(--ed-muted,#5C6663)]">Deja de mostrarse en los hoteles.</p>
        <form action={action} className="mt-4 flex flex-wrap gap-2">
          <input type="hidden" name="eventId" value={eventId} />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-[var(--ed-primary-h,56px)] flex-1 items-center justify-center rounded-[var(--ed-radius-btn-lg,16px)] border border-[var(--ed-accent,#134E48)] bg-white px-4 text-base font-bold text-[var(--ed-accent,#134E48)] shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="inline-flex min-h-[var(--ed-primary-h,56px)] flex-1 items-center justify-center rounded-[var(--ed-radius-btn-lg,16px)] bg-red-800 px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-red-600/40"
          >
            Sí, archivar
          </button>
        </form>
      </BottomSheet>
    </>
  );
}
