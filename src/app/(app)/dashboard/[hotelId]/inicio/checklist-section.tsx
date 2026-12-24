"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

import type { ChecklistItem } from "@/lib/inicio-checklist";

/**
 * «Dejá tu hotel listo»: se puede ocultar y el navegador lo recuerda por
 * hotel (localStorage de este navegador). Con todo listo, el bloque se
 * reemplaza por la línea «Tu hotel está listo».
 */
export function ChecklistSection({
  hotelId,
  items,
  doneCount,
  total,
  allDone,
}: {
  hotelId: string;
  items: ChecklistItem[];
  doneCount: number;
  total: number;
  allDone: boolean;
}) {
  const storageKey = `tuhotel-inicio-checklist-oculta-${hotelId}`;
  const storedHidden = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return window.localStorage.getItem(storageKey) === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const [override, setOverride] = useState<boolean | null>(null);
  const hidden = override ?? storedHidden;

  const setStoredHidden = (value: boolean) => {
    setOverride(value);
    try {
      if (value) window.localStorage.setItem(storageKey, "1");
      else window.localStorage.removeItem(storageKey);
    } catch {
      // Sin almacenamiento disponible: solo vale para esta visita.
    }
  };

  if (total === 0) return null;

  const cardClass =
    "rounded-[var(--ini-radius-card,18px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] p-5 shadow-sm";

  if (allDone) {
    return (
      <section className={cardClass} aria-label="Estado del hotel">
        <p className="flex min-h-11 items-center gap-2 text-base font-bold text-[var(--ini-accent,#134E48)]">
          <span aria-hidden="true">✓</span> Tu hotel está listo
        </p>
      </section>
    );
  }

  if (hidden) {
    return (
      <p>
        <button
          type="button"
          onClick={() => setStoredHidden(false)}
          className="inline-flex min-h-11 items-center rounded-[var(--ini-radius-btn,12px)] border border-[var(--ini-line,#E4E4DF)] bg-[var(--ini-surface,#FFFFFF)] px-4 text-sm font-semibold text-[var(--ini-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          Mostrar «Dejá tu hotel listo» ({doneCount} de {total})
        </button>
      </p>
    );
  }

  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  return (
    <section className={cardClass} aria-label="Dejá tu hotel listo">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="ini-display text-lg leading-none font-extrabold text-[var(--ini-ink,#1C2624)]">
            Dejá tu hotel listo
          </h2>
          <p className="mt-1.5 text-[13px] text-[var(--ini-muted,#5C6663)]">
            {doneCount} de {total}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setStoredHidden(true)}
          className="inline-flex min-h-11 items-center rounded-[var(--ini-radius-btn,12px)] px-3 text-sm font-semibold text-[var(--ini-muted,#5C6663)] outline-none hover:text-[var(--ini-ink,#1C2624)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          Ocultar
        </button>
      </div>

      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--ini-line,#E4E4DF)]"
        role="progressbar"
        aria-valuenow={doneCount}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label="Avance de configuración"
      >
        <div
          className="h-full rounded-full bg-[var(--ini-accent,#134E48)] transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="mt-4 divide-y divide-[var(--ini-line,#E4E4DF)]">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-3 py-1">
            <span
              aria-hidden="true"
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                item.done
                  ? "bg-[var(--ini-accent,#134E48)] text-white"
                  : "border border-[var(--ini-line,#E4E4DF)] text-[var(--ini-muted,#5C6663)]"
              }`}
            >
              {item.done ? "✓" : "•"}
            </span>
            <span className="min-w-0 flex-1 text-sm font-medium text-[var(--ini-ink,#1C2624)]">
              {item.label}
            </span>
            {!item.done && (
              <Link
                href={item.href}
                className="inline-flex min-h-11 shrink-0 items-center rounded-[var(--ini-radius-btn,12px)] bg-[var(--ini-accent-soft,#E7EFED)] px-3 text-sm font-bold text-[var(--ini-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                {item.buttonLabel} ›
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
