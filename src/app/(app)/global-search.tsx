"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  globalSearch,
  type GlobalSearchGroup,
} from "./dashboard/[hotelId]/search-actions";

const magnifierIcon = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </>
);

/**
 * Buscador global del hotel actual (botón en el encabezado + Ctrl/Cmd+K):
 * reservas, huéspedes y habitaciones (solo los grupos con permiso), con
 * navegación por teclado (↑/↓ y Enter).
 */
export function GlobalSearch({
  hotelId,
  triggerClassName,
  triggerContent,
}: {
  hotelId: string | null;
  /** Clases completas del botón disparador (menú nuevo); por defecto, ícono sobre barra oscura. */
  triggerClassName?: string;
  triggerContent?: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<GlobalSearchGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const flatItems = useMemo(
    () => groups.flatMap((g) => g.items),
    [groups],
  );

  // Atajo global Ctrl/Cmd+K.
  useEffect(() => {
    if (!hotelId) return;
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotelId]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Búsqueda en servidor con mínimo de 2 caracteres y debounce corto.
  useEffect(() => {
    if (!open || !hotelId) return;
    const q = query.trim();
    if (q.length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      const result = await globalSearch(hotelId, q);
      setGroups(result.groups);
      setLoading(false);
      setActiveIndex(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [open, query, hotelId]);

  if (!hotelId) return null;

  let flatCursor = -1;

  function openItem(index: number) {
    const item = flatItems[index];
    if (!item) return;
    setOpen(false);
    router.push(item.href);
  }

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, flatItems.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && flatItems.length > 0) {
      e.preventDefault();
      openItem(activeIndex);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buscar (Ctrl+K)"
        title="Buscar (Ctrl+K)"
        className={
          triggerClassName ??
          "rounded-lg p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
        }
      >
        {triggerContent ?? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
            aria-hidden="true"
          >
            {magnifierIcon}
          </svg>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-stone-900/50 px-4 pt-24"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Buscar en el hotel"
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm shadow-xl"
          >
            <div className="flex items-center gap-2 border-b border-stone-200 px-4">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5 shrink-0 text-stone-400"
                aria-hidden="true"
              >
                {magnifierIcon}
              </svg>
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onInputKeyDown}
                placeholder="Buscar código de reserva, huésped o habitación…"
                aria-label="Buscar en el hotel"
                autoComplete="off"
                className="min-h-14 flex-1 bg-white text-base text-stone-900 outline-none placeholder:text-stone-400"
              />
              <kbd className="hidden shrink-0 rounded border border-stone-300 px-1.5 py-0.5 text-[10px] font-medium text-stone-500 sm:block">
                ESC
              </kbd>
            </div>

            <div className="max-h-[50vh] overflow-y-auto p-2">
              {query.trim().length < 2 ? (
                <p className="px-3 py-6 text-center text-sm text-stone-500">
                  Escribí al menos 2 caracteres para buscar.
                </p>
              ) : loading ? (
                <p className="px-3 py-6 text-center text-sm text-stone-500">Buscando…</p>
              ) : flatItems.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-stone-500">
                  Sin resultados para «{query.trim()}».
                </p>
              ) : (
                groups.map((group) => (
                  <div key={group.key} className="mb-1">
                    <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      {group.label}
                    </p>
                    <ul>
                      {group.items.map((item) => {
                        flatCursor += 1;
                        const index = flatCursor;
                        const active = index === activeIndex;
                        return (
                          <li key={`${group.key}-${item.id}`}>
                            <Link
                              href={item.href}
                              onClick={() => setOpen(false)}
                              onMouseEnter={() => setActiveIndex(index)}
                              className={`block rounded-lg px-3 py-2.5 text-sm ${
                                active ? "bg-brand-50 text-brand-900" : "text-stone-700"
                              }`}
                            >
                              <span className="block font-medium">{item.title}</span>
                              <span className="block truncate text-xs text-stone-500">
                                {item.subtitle}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>

            <p className="border-t border-stone-200 px-4 py-2 text-[11px] text-stone-400">
              ↑↓ para moverte · Enter para abrir · ESC para cerrar
            </p>
          </div>
        </div>
      )}
    </>
  );
}
