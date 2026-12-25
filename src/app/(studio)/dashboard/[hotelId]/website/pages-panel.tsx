"use client";

import { useState } from "react";

import type {
  WebsiteNavItem,
  WebsitePage,
} from "@/lib/website-model";

import { SiteIcon } from "./site-icons";

/**
 * Panel izquierdo del editor: páginas del sitio y menú de navegación.
 * Lista, inicio marcado, crear, duplicar, renombrar (doble clic o botón; el slug
 * no cambia, para no romper vínculos), reordenar arrastrando y eliminar con
 * confirmación en dos pasos. Muestra cuántos vínculos salen de cada página y el
 * bloque «Revisar vínculos» (Paquete 17, A5–A6). No guarda: todo pasa por los `on…`.
 */

/** Aviso del bloque «Revisar vínculos», ya armado por el editor. */
export type LinkIssue = { key: string; text: string; action: string; onAction: () => void };
export function PagesPanel({
  pages,
  activeIndex,
  nav,
  onSwitch,
  onAdd,
  onDuplicate,
  onRename,
  onReorder,
  onRemove,
  onChangeNav,
  outgoing,
  incomingCount,
  issues,
}: {
  pages: WebsitePage[];
  activeIndex: number;
  nav?: WebsiteNavItem[];
  onSwitch: (index: number) => void;
  onAdd: () => void;
  onDuplicate: (index: number) => void;
  onRename: (index: number, title: string) => void;
  onReorder: (from: number, to: number) => void;
  /** Borrar la página; con `retargetToHome`, sus vínculos entrantes pasan a la de inicio. */
  onRemove: (index: number, retargetToHome?: boolean) => void;
  onChangeNav: (nav: WebsiteNavItem[]) => void;
  /** Vínculos que salen de cada página («3 →»). */
  outgoing: Map<string, number>;
  /** Botones de otras páginas que llevan a una página. */
  incomingCount: (slug: string) => number;
  issues: LinkIssue[];
}) {
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [dragPage, setDragPage] = useState<number | null>(null);
  const [dragNav, setDragNav] = useState<number | null>(null);

  // Menú efectivo: el guardado, o todas las páginas en su orden.
  const effectiveNav: WebsiteNavItem[] =
    nav && nav.length > 0
      ? nav.filter((item) => pages.some((page) => page.slug === item.pageSlug))
      : pages.map((page) => ({ pageSlug: page.slug }));
  const navSlugs = new Set(effectiveNav.map((item) => item.pageSlug));
  const hiddenPages = pages.filter((page) => !navSlugs.has(page.slug));
  const pageBySlug = new Map(pages.map((page) => [page.slug, page]));

  function commitNav(rows: WebsiteNavItem[]) {
    onChangeNav(rows.map((row) => ({ ...row, label: row.label?.trim() || undefined })));
  }

  function toggleVisible(slug: string, visible: boolean) {
    if (visible) {
      if (navSlugs.has(slug)) return;
      commitNav([...effectiveNav, { pageSlug: slug }]);
    } else {
      commitNav(effectiveNav.filter((item) => item.pageSlug !== slug));
    }
  }

  function setLabel(slug: string, label: string) {
    commitNav(
      effectiveNav.map((item) =>
        item.pageSlug === slug ? { ...item, label } : item,
      ),
    );
  }

  function moveNav(from: number, to: number) {
    if (from === to || to < 0 || to >= effectiveNav.length) return;
    const rows = [...effectiveNav];
    const [row] = rows.splice(from, 1);
    rows.splice(to, 0, row);
    commitNav(rows);
  }

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-stone-200 px-3 py-2">
        <p className="text-xs font-semibold uppercase text-stone-400">Páginas</p>
        <button
          type="button"
          onClick={onAdd}
          disabled={pages.length >= 20}
          title="Crear una página nueva"
          className="rounded border border-dashed border-stone-300 px-1.5 py-0.5 text-xs font-medium text-stone-600 hover:bg-stone-100 disabled:opacity-40"
        >
          + Página
        </button>
      </div>

      <div className="max-h-52 min-h-0 overflow-y-auto p-1.5">
        {pages.map((page, index) => {
          const active = index === activeIndex;
          const confirming = pendingDelete === page.slug;
          return (
            <div
              key={page.slug}
              draggable
              onDragStart={() => setDragPage(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragPage !== null) onReorder(dragPage, index);
                setDragPage(null);
              }}
              className={`mb-1 rounded border px-1.5 py-1 ${
                active
                  ? "border-brand-800 bg-brand-800 text-white"
                  : "border-transparent text-stone-700 hover:bg-stone-200/70"
              }`}
            >
              <div className="flex items-center gap-1">
                <span
                  title="Arrastrá para reordenar"
                  className="cursor-grab select-none text-xs opacity-50"
                >
                  ⋮⋮
                </span>

                {editingSlug === page.slug ? (
                  <input
                    autoFocus
                    aria-label={`Nombre de la página ${page.title}`}
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onBlur={() => {
                      if (draftTitle.trim()) onRename(index, draftTitle.trim());
                      setEditingSlug(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setEditingSlug(null);
                    }}
                    className="min-w-0 flex-1 rounded border border-stone-300 px-1 py-0.5 text-xs text-stone-800 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onSwitch(index)}
                    onDoubleClick={() => {
                      setEditingSlug(page.slug);
                      setDraftTitle(page.title);
                    }}
                    aria-current={active ? "page" : undefined}
                    className="min-w-0 flex-1 truncate text-left text-xs font-medium"
                    title={`${page.slug}${index === 0 ? " · página de inicio" : ""} · doble clic para renombrar`}
                  >
                    {page.title}
                  </button>
                )}

                {(outgoing.get(page.slug) ?? 0) > 0 && (
                  <span
                    data-testid="outgoing-count"
                    title={`${outgoing.get(page.slug)} vínculo${outgoing.get(page.slug) === 1 ? "" : "s"} a otras páginas`}
                    className={`shrink-0 text-xs tabular-nums ${active ? "text-white/80" : "text-stone-400"}`}
                  >
                    {outgoing.get(page.slug)}{" "}
                    <SiteIcon name="arrowRight" className="inline h-3.5 w-3.5 align-[-2px]" />
                  </span>
                )}
                {index === 0 && (
                  <span
                    title="Página de inicio"
                    className={`shrink-0 rounded px-1 text-xs font-semibold uppercase ${
                      active ? "bg-white/20 text-white" : "bg-stone-200 text-stone-600"
                    }`}
                  >
                    Inicio
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingSlug(page.slug);
                    setDraftTitle(page.title);
                  }}
                  title="Renombrar página"
                  aria-label={`Renombrar ${page.title}`}
                  className="shrink-0 text-xs leading-none opacity-60 hover:opacity-100"
                >
                  <SiteIcon name="pen" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicate(index)}
                  title="Duplicar página"
                  aria-label={`Duplicar ${page.title}`}
                  className="shrink-0 text-xs leading-none opacity-60 hover:opacity-100"
                >
                  <SiteIcon name="copy" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(page.slug)}
                  disabled={pages.length <= 1}
                  title="Eliminar página"
                  aria-label={`Eliminar ${page.title}`}
                  className={`shrink-0 text-xs leading-none opacity-60 hover:opacity-100 disabled:opacity-25 ${
                    active ? "text-white" : "text-red-600"
                  }`}
                >
                  <SiteIcon name="close" className="h-4 w-4" />
                </button>
              </div>

              {confirming && (() => {
                const incoming = incomingCount(page.slug);
                const home = pages.find((_, i) => i !== index);
                return (
                  <div
                    role="group"
                    aria-label={`Confirmar eliminar ${page.title}`}
                    className="mt-1 rounded bg-red-50 px-1.5 py-1 text-xs text-red-800"
                  >
                    <p>
                      ¿Eliminar «{page.title}»?
                      {incoming > 0 &&
                        ` ${incoming === 1 ? "1 botón de otra página lleva" : `${incoming} botones de otras páginas llevan`} a ella y ${incoming === 1 ? "quedaría" : "quedarían"} sin destino.`}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {incoming > 0 && home && (
                        <button
                          type="button"
                          onClick={() => {
                            onRemove(index, true);
                            setPendingDelete(null);
                          }}
                          className="rounded bg-red-600 px-1.5 py-0.5 font-semibold text-white hover:bg-red-500"
                        >
                          Sí, y pasarlos a «{home.title}»
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onRemove(index);
                          setPendingDelete(null);
                        }}
                        className={
                          incoming > 0
                            ? "rounded border border-red-300 px-1.5 py-0.5 hover:bg-red-100"
                            : "rounded bg-red-600 px-1.5 py-0.5 font-semibold text-white hover:bg-red-500"
                        }
                      >
                        {incoming > 0 ? "Sí, dejarlos sin destino" : "Sí"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(null)}
                        className="rounded border border-red-200 px-1.5 py-0.5 hover:bg-red-100"
                      >
                        No
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      <section aria-label="Revisar vínculos" className="border-t border-stone-200 px-3 py-2">
        <p className="text-xs font-semibold uppercase text-stone-400">Revisar vínculos</p>
        {issues.length === 0 ? (
          <p className="mt-0.5 text-xs leading-snug text-stone-400">
            Todo en orden: cada botón lleva a una página que existe.
          </p>
        ) : (
          <ul className="mt-1 space-y-1">
            {issues.map((issue) => (
              <li
                key={issue.key}
                className="rounded border border-amber-200 bg-amber-50 px-1.5 py-1 text-xs leading-snug text-amber-900"
              >
                <p>{issue.text}</p>
                <button
                  type="button"
                  onClick={issue.onAction}
                  className="mt-0.5 font-semibold text-amber-900 underline hover:text-amber-700"
                >
                  {issue.action}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="border-t border-stone-200 px-3 py-2">
        <p className="text-xs font-semibold uppercase text-stone-400">
          Menú de navegación
        </p>
        <p className="mt-0.5 text-xs leading-snug text-stone-400">
          Elegí qué páginas aparecen, en qué orden y con qué nombre.
        </p>
      </div>

      <div className="max-h-56 min-h-0 overflow-y-auto px-1.5 pb-2">
        {effectiveNav.map((item, index) => {
          const page = pageBySlug.get(item.pageSlug);
          if (!page) return null;
          return (
            <div
              key={item.pageSlug}
              draggable
              onDragStart={() => setDragNav(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragNav !== null) moveNav(dragNav, index);
                setDragNav(null);
              }}
              className="mb-1 rounded border border-stone-200 bg-stone-50 px-1.5 py-1"
            >
              <div className="flex items-center gap-1">
                <span
                  title="Arrastrá para reordenar el menú"
                  className="cursor-grab select-none text-xs text-stone-400"
                >
                  ⋮⋮
                </span>
                <label className="flex shrink-0 items-center gap-1 text-xs text-stone-500">
                  <input
                    type="checkbox"
                    checked
                    onChange={(e) => toggleVisible(item.pageSlug, e.target.checked)}
                    aria-label={`Mostrar ${page.title} en el menú`}
                    className="accent-stone-900"
                  />
                  ver
                </label>
                <input
                  value={item.label ?? ""}
                  onChange={(e) => setLabel(item.pageSlug, e.target.value)}
                  placeholder={page.title}
                  aria-label={`Nombre en el menú de ${page.title}`}
                  className="min-w-0 flex-1 rounded border border-stone-300 px-1 py-0.5 text-xs text-stone-800 outline-none focus:border-brand-800"
                />
              </div>
            </div>
          );
        })}

        {hiddenPages.length > 0 && (
          <p className="mt-1 px-1 text-xs font-semibold uppercase text-stone-400">
            Fuera del menú
          </p>
        )}
        {hiddenPages.map((page) => (
          <label
            key={page.slug}
            className="mt-1 flex items-center gap-1.5 rounded px-1.5 py-1 text-xs text-stone-600 hover:bg-stone-200/60"
          >
            <input
              type="checkbox"
              checked={false}
              onChange={(e) => toggleVisible(page.slug, e.target.checked)}
              aria-label={`Mostrar ${page.title} en el menú`}
              className="accent-stone-900"
            />
            {page.title}
          </label>
        ))}
      </div>
    </div>
  );
}
