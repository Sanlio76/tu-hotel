"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export type ListToolbarParams = Record<string, string | string[] | undefined>;

const FILTER_KEYS = ["q", "status", "category", "from", "to"] as const;

/**
 * Barra de búsqueda/filtros de un listado: texto con debounce, filtros
 * secundarios como children (select/fecha/SearchSelect), contador, limpiar y
 * paginación. Todo el estado vive en la URL (?q=&status=&category=&from=&to=
 * &page=) para persistir al recargar y poder compartir el enlace.
 */
export function ListToolbar({
  params,
  total,
  page = 1,
  totalPages = 1,
  searchPlaceholder = "Buscar…",
  searchParam = "q",
  extraFilterParams = [],
  children,
}: {
  params: ListToolbarParams;
  total?: number;
  page?: number;
  totalPages?: number;
  searchPlaceholder?: string;
  searchParam?: string;
  /** Parámetros de URL adicionales que la barra también limpia/actualiza (ej. actor, hotel). */
  extraFilterParams?: string[];
  children?: ReactNode | ((helpers: { updateParam: (key: string, value: string) => void }) => ReactNode);
}) {
  const allFilterKeys = [...FILTER_KEYS, ...extraFilterParams];
  const router = useRouter();
  const initialQ = single(params[searchParam]);
  const [query, setQuery] = useState(initialQ);

  const current = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const v = single(value);
    if (v !== undefined && v !== "") current.set(key, v);
  }
  const hasActiveFilters = allFilterKeys.some((k) => (current.get(k) ?? "") !== "");
  const pendingTextRef = useRef<Record<string, string>>({});
  const textTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function buildUrl(mutator: (next: URLSearchParams) => void): string {
    const next = new URLSearchParams(current);
    mutator(next);
    const qs = next.toString();
    return qs ? `?${qs}` : "?";
  }

  function applyUpdates(updates: Record<string, string>) {
    const href = buildUrl((next) => {
      for (const [key, value] of Object.entries(updates)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      next.delete("page");
    });
    router.replace(href, { scroll: false });
  }

  function updateParam(key: string, value: string) {
    applyUpdates({ [key]: value });
  }

  // Búsqueda de texto automática desde la segunda letra, con debounce de 300 ms (resetea la página).
  useEffect(() => {
    const q = query.trim();
    if (q === initialQ) return;
    if (q.length === 1) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(current);
      if (q) next.set(searchParam, q);
      else next.delete(searchParam);
      next.delete("page");
      const qs = next.toString();
      router.replace(qs ? `?${qs}` : "?", { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
    // `current`/`initialQ` se recalculan por render; solo manda el texto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, searchParam, router]);

  function onFilterChange(e: React.ChangeEvent<HTMLElement>) {
    const target = e.target as HTMLInputElement | HTMLSelectElement;
    const name = target.name;
    if (!name || !allFilterKeys.includes(name)) return;
    if (name === searchParam) return;
    // Textos secundarios (ej. actor/acción): se aplican con debounce para no recargar por tecla.
    const isText =
      target instanceof HTMLInputElement &&
      (target.type === "text" || target.type === "search" || target.type === "");
    if (isText) {
      pendingTextRef.current[name] = target.value;
      if (textTimerRef.current) clearTimeout(textTimerRef.current);
      textTimerRef.current = setTimeout(() => {
        applyUpdates({ ...pendingTextRef.current });
        pendingTextRef.current = {};
      }, 500);
      return;
    }
    updateParam(name, target.value);
  }

  const pageHref = (p: number) => buildUrl((next) => next.set("page", String(p)));

  const renderedChildren =
    typeof children === "function" ? children({ updateParam }) : children;

  return (
    <div className="space-y-2">
      <div
        className="flex flex-wrap items-end gap-2 rounded-2xl border border-stone-200 bg-white shadow-sm p-3"
        onChange={onFilterChange}
      >
        <div className="min-w-52 flex-1">
          <label className="sr-only" htmlFor="list-toolbar-search">
            Buscar
          </label>
          <input
            id="list-toolbar-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            autoComplete="off"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20 sm:text-sm"
          />
        </div>
        {renderedChildren}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              router.replace(
                buildUrl((next) => {
                  for (const k of allFilterKeys) next.delete(k);
                  next.delete("page");
                }),
                { scroll: false },
              );
            }}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100"
          >
            Limpiar
          </button>
        )}
        {typeof total === "number" && (
          <p className="ml-auto px-1 py-2 text-xs text-stone-500">
            {total} {total === 1 ? "resultado" : "resultados"}
          </p>
        )}
      </div>

      {totalPages > 1 && (
        <nav aria-label="Paginación" className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link
              href={pageHref(page - 1)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100"
            >
              Anterior
            </Link>
          ) : (
            <span className="rounded-lg border border-stone-200 px-3 py-1.5 text-stone-300">
              Anterior
            </span>
          )}
          <span className="text-stone-500">
            Página {page} de {totalPages}
          </span>
          {page < totalPages ? (
            <Link
              href={pageHref(page + 1)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium hover:bg-stone-100"
            >
              Siguiente
            </Link>
          ) : (
            <span className="rounded-lg border border-stone-200 px-3 py-1.5 text-stone-300">
              Siguiente
            </span>
          )}
        </nav>
      )}
    </div>
  );
}

function single(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}
