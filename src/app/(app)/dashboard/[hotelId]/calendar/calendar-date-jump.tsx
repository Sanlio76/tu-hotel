"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Navegación por días del Calendario (etapa 6): flecha anterior, botón de
 * fecha (mes visible, despliega «Ir a fecha») y flecha siguiente. Reemplaza
 * los saltos de días y los enlaces Anterior/Siguiente con los mismos hrefs
 * y parámetros de siempre (`generalHref` / `view=room`); solo cambia la
 * presentación. El destino del salto se calcula igual que antes: en modo
 * rango, `start=<fecha elegida>`; en vista por habitación, `month=<su mes>`.
 */
export function CalendarDateJump({
  label,
  basePath,
  target,
  initialDate,
  prevHref,
  nextHref,
  todayHref,
  prevLabel,
  nextLabel,
  navLabel = "Navegación de días",
}: {
  /** Texto del botón de fecha (mes visible, p. ej. «Febrero 2027»). */
  label: string;
  basePath: string;
  target:
    | { kind: "range"; days: string; category?: string }
    | { kind: "month"; roomId?: string };
  initialDate: string;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  prevLabel: string;
  nextLabel: string;
  navLabel?: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const [open, setOpen] = useState(false);

  const arrowClass =
    "grid h-11 w-11 shrink-0 place-items-center rounded-[var(--cal-radius-btn,12px)] border border-[var(--cal-line,#E4E4DF)] bg-[var(--cal-surface,#FFFFFF)] text-[var(--cal-ink,#1C2624)] outline-none transition-colors hover:bg-[var(--cal-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40";

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const picked = String(new FormData(event.currentTarget).get("start") ?? "");
    if (!picked) return;
    const params = new URLSearchParams();
    if (target.kind === "range") {
      params.set("view", "general");
      params.set("start", picked);
      params.set("days", target.days);
      if (target.category) params.set("category", target.category);
    } else {
      params.set("view", "room");
      params.set("month", picked.slice(0, 7));
      if (target.roomId) params.set("room", target.roomId);
    }
    setOpen(false);
    router.push(`${basePath}?${params.toString()}`);
  }

  return (
    <nav aria-label={navLabel} className="flex flex-wrap items-center gap-2">
      <Link href={prevHref} aria-label={prevLabel} className={arrowClass}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 6-6 6 6 6" />
        </svg>
      </Link>
      <details
        open={open}
        onToggle={(e) => setOpen(e.currentTarget.open)}
        className="relative"
      >
        <summary
          onClick={(e) => {
            e.preventDefault();
            setOpen((v) => !v);
          }}
          className="flex min-h-[var(--cal-control-h,44px)] cursor-pointer list-none items-center gap-2 rounded-[var(--cal-radius-btn,12px)] border border-[var(--cal-line,#E4E4DF)] bg-[var(--cal-surface,#FFFFFF)] px-3 font-semibold text-[var(--cal-ink,#1C2624)] outline-none transition-colors hover:bg-[var(--cal-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40 [&::-webkit-details-marker]:hidden"
        >
          <span className="cal-display">{label}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 2v4M16 2v4" />
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M3 10h18" />
          </svg>
        </summary>
        <form
          onSubmit={submit}
          className="absolute left-1/2 top-full z-40 mt-2 w-64 -translate-x-1/2 rounded-[var(--cal-radius-card,18px)] border border-[var(--cal-line,#E4E4DF)] bg-[var(--cal-surface,#FFFFFF)] p-3 shadow-xl"
        >
          <label htmlFor={inputId} className="text-sm font-medium text-[var(--cal-ink,#1C2624)]">
            Ir a fecha
          </label>
          <input
            key={initialDate}
            id={inputId}
            name="start"
            type="date"
            required
            defaultValue={initialDate}
            className="mt-1 block min-h-[var(--cal-control-h,44px)] w-full rounded-[var(--cal-radius-btn,12px)] border border-[var(--cal-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--cal-ink,#1C2624)] outline-none focus:border-[var(--cal-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
          />
          <button
            type="submit"
            className="mt-2 flex min-h-[var(--cal-control-h,44px)] w-full items-center justify-center rounded-[var(--cal-radius-btn,12px)] bg-[var(--cal-accent,#134E48)] px-4 font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            Ir
          </button>
        </form>
      </details>
      <Link href={nextHref} aria-label={nextLabel} className={arrowClass}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </Link>
      <Link
        href={todayHref}
        className="flex min-h-[var(--cal-control-h,44px)] items-center justify-center rounded-[var(--cal-radius-btn,12px)] border border-[var(--cal-accent,#134E48)] bg-white px-4 font-semibold text-[var(--cal-accent,#134E48)] outline-none transition-colors hover:bg-[var(--cal-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
      >
        Hoy
      </Link>
    </nav>
  );
}
