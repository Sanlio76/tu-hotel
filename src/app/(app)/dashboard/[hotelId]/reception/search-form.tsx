"use client";

import { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { BottomSheet } from "@/components/ui/bottom-sheet";

/**
 * Buscador de Recepción con búsqueda automática al tipear (desde la segunda
 * letra, con debounce y navegación suave: el input conserva foco y texto).
 * El botón Buscar queda como respaldo/Enter.
 */
export function ReceptionSearchForm({
  hotelId,
  defaultValue,
  onNavigate,
}: {
  hotelId: string;
  defaultValue: string;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(defaultValue);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function submit(term: string) {
    const trimmed = term.trim();
    const params = new URLSearchParams();
    const tab = searchParams.get("tab");
    if (tab) params.set("tab", tab);
    if (trimmed) params.set("code", trimmed);
    const qs = params.toString();
    router.replace(`/dashboard/${hotelId}/reception${qs ? `?${qs}` : ""}`, {
      scroll: false,
    });
    onNavigate?.();
  }

  function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const next = event.target.value;
    setValue(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (next.trim().length === 1) return;
      submit(next);
    }, 400);
  }

  return (
    <form
      method="get"
      action={`/dashboard/${hotelId}/reception`}
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
    >
      <label className="sr-only" htmlFor="reception-code">
        Buscar por código, huésped o habitación
      </label>
      <span className="relative block">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-400"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          id="reception-code"
          name="code"
          value={value}
          onChange={onChange}
          placeholder="Nombre, código o habitación"
          autoComplete="off"
          className="h-11 w-44 rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] pr-3 pl-9 text-sm transition-colors outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 lg:w-72"
        />
      </span>
    </form>
  );
}

/** Lupa de celular (etapa 1): abre el mismo buscador en una ventana inferior. */
export function MobileReceptionSearchButton({
  hotelId,
  defaultValue,
}: {
  hotelId: string;
  defaultValue: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Abrir búsqueda"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="grid min-h-[var(--rec-control-h,44px)] min-w-[var(--rec-control-h,44px)] place-items-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] text-[var(--rec-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 sm:hidden"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4-4" />
        </svg>
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Buscar">
        <ReceptionSearchForm
          hotelId={hotelId}
          defaultValue={defaultValue}
          onNavigate={() => setOpen(false)}
        />
      </BottomSheet>
    </>
  );
}
