"use client";

import { useEffect, useMemo, useState } from "react";

import {
  PortalBlockView,
  type PortalBlockContext,
} from "@/components/guest-portal/portal-block-view";
import { buttonClass } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { formatPdfSize } from "@/lib/guest-rules-pdf";
import { MAX_UPLOAD_BYTES } from "@/lib/image-upload";
import { MAX_PDF_BYTES } from "@/lib/pdf-upload";
import {
  addGuestPortalPage,
  deleteGuestPortalPage,
  guestPortalLayoutSchema,
  isDeletableGuestPortalBlock,
  mergePortalTemplate,
  moveGuestPortalBlock,
  moveGuestPortalBlockToPage,
  moveGuestPortalPage,
  newGuestPortalBlock,
  nextGuestPortalBlockId,
  normalizeGuestPortalLayout,
  pickLocalized,
  removeGuestPortalBlock,
  setGuestPortalBlockVisible,
  type GuestPortalBlock,
  type GuestPortalLayout,
  type GuestPortalPageLayout,
  type NewGuestPortalBlockType,
} from "@/lib/guest-portal-layout";
import type { PortalTemplate } from "@/lib/portal-templates";

import { saveGuestPortalLayout } from "./actions";

const TYPE_LABEL: Record<GuestPortalBlock["type"], string> = {
  horarios: "Horarios",
  pin: "Código de cargo",
  checkin: "Check-in y QR",
  reglas: "Reglas",
  info: "Información",
  agenda: "Actividades",
  texto: "Texto y título",
  wifi: "Wifi",
  enlace: "Botón con enlace",
  telefonos: "Teléfonos útiles",
  foto: "Foto",
  pdf: "PDF",
};

const TYPE_ICON: Record<GuestPortalBlock["type"], string> = {
  horarios: "🕐",
  pin: "🔑",
  checkin: "📋",
  reglas: "📜",
  info: "ℹ️",
  agenda: "🗓️",
  texto: "📝",
  wifi: "📶",
  enlace: "🔗",
  telefonos: "☎️",
  foto: "🖼️",
  pdf: "📄",
};

const ADD_OPTIONS: Array<{ type: NewGuestPortalBlockType; label: string; icon: string }> = [
  { type: "texto", label: "Texto y título", icon: "📝" },
  { type: "wifi", label: "Wifi", icon: "📶" },
  { type: "enlace", label: "Botón con enlace", icon: "🔗" },
  { type: "telefonos", label: "Teléfonos útiles", icon: "☎️" },
  { type: "foto", label: "Foto", icon: "🖼️" },
  { type: "pdf", label: "PDF", icon: "📄" },
];

const touchButton =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-stone-300 bg-white px-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40";

/**
 * Editor por bloques del portal «Mi estadía» (Paquete 26, M2): lista a la
 * izquierda, vista previa de celular (340 px) a la derecha con los MISMOS
 * componentes del portal real. En pantallas angostas se apila.
 */
export function GuestPortalEditor({
  hotelId,
  canManage,
  initialLayout,
  templates,
  hotelName,
  bookingCode,
  guestUrl,
  previewCtx,
}: {
  hotelId: string;
  canManage: boolean;
  initialLayout: GuestPortalLayout;
  templates: PortalTemplate[];
  hotelName: string;
  bookingCode: string | null;
  guestUrl: string | null;
  previewCtx: PortalBlockContext;
}) {
  const firstPage: GuestPortalPageLayout = initialLayout.pages[0] ?? {
    id: "mi-estadia",
    name_es: "Mi estadía",
    blocks: [],
  };
  const [pages, setPages] = useState<GuestPortalPageLayout[]>(
    initialLayout.pages.length > 0 ? initialLayout.pages : [firstPage],
  );
  const [activePageId, setActivePageId] = useState<string>(firstPage.id);
  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? firstPage;
  const blocks = activePage.blocks;
  const setBlocks = (
    updater: GuestPortalBlock[] | ((prev: GuestPortalBlock[]) => GuestPortalBlock[]),
  ) =>
    setPages((prev) =>
      prev.map((p) =>
        p.id === activePage.id
          ? { ...p, blocks: typeof updater === "function" ? updater(p.blocks) : updater }
          : p,
      ),
    );
  const [selectedId, setSelectedId] = useState<string | null>(firstPage.blocks[0]?.id ?? null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(templates[0]?.id ?? null);
  const [confirmApply, setConfirmApply] = useState(false);
  const [confirmDeletePageId, setConfirmDeletePageId] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    pages: GuestPortalPageLayout[];
    activePageId: string;
  } | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  // Etapa 20: en celular, pestañas Bloques/Vista previa y edición a pantalla
  // completa (estado visual; en escritorio todo se ve junto).
  const [mobileTab, setMobileTab] = useState<"bloques" | "vista">("bloques");
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [pageEditing, setPageEditing] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [templatePageIdx, setTemplatePageIdx] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"image" | "pdf" | null>(null);
  const [uploadError, setUploadError] = useState<{ blockId: string; message: string } | null>(null);

  const selected = blocks.find((b) => b.id === selectedId) ?? null;

  const layoutToSave = useMemo(
    () => normalizeGuestPortalLayout({ v: 1, pages }),
    [pages],
  );
  const layoutJson = JSON.stringify(layoutToSave);
  const initialLayoutJson = useMemo(
    () => JSON.stringify(normalizeGuestPortalLayout(initialLayout)),
    [initialLayout],
  );
  const dirty = layoutJson !== initialLayoutJson;

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null;

  function applyTemplate(tpl: PortalTemplate) {
    setUndoSnapshot({ pages, activePageId });
    const merged = mergePortalTemplate({ v: 1, pages }, tpl.layout);
    setPages(merged.pages);
    const nextFirst = merged.pages[0];
    if (nextFirst) setActivePageId(nextFirst.id);
    setSelectedId(nextFirst?.blocks[0]?.id ?? null);
    setConfirmApply(false);
    setShowTemplates(false);
    setFormError(null);
  }

  function undoTemplate() {
    if (!undoSnapshot) return;
    setPages(undoSnapshot.pages);
    setActivePageId(undoSnapshot.activePageId);
    setSelectedId(undoSnapshot.pages[0]?.blocks[0]?.id ?? null);
    setUndoSnapshot(null);
  }

  function onAddPage() {
    const next = addGuestPortalPage(pages);
    if (!next) {
      setFormError("El portal admite hasta 5 páginas.");
      return;
    }
    setPages(next);
    const creada = next[next.length - 1];
    if (creada) {
      setActivePageId(creada.id);
      setSelectedId(null);
      // La página nueva se nombra enseguida: se abre su editor.
      setPageEditing(true);
      setMobileEditorOpen(true);
    }
    setFormError(null);
  }

  function onDeletePage(id: string) {
    const next = deleteGuestPortalPage(pages, id);
    setConfirmDeletePageId(null);
    if (!next) {
      setFormError(
        "No se puede borrar esa página: la primera no se borra, o sus bloques no entran en la primera página, o ambas tienen el código de cargo.",
      );
      return;
    }
    setPages(next);
    if (id === activePageId) setActivePageId(next[0]?.id ?? activePageId);
    setSelectedId(next[0]?.blocks[0]?.id ?? null);
    setFormError(null);
  }

  function onMoveBlockToPage(blockId: string, targetPageId: string) {
    if (!targetPageId) return;
    const target = pages.find((p) => p.id === targetPageId);
    const moved = blocks.find((b) => b.id === blockId);
    if (!target || !moved) return;
    if (target.blocks.length >= 30) {
      setFormError("Esa página ya tiene el máximo de 30 bloques.");
      return;
    }
    setPages((prev) => moveGuestPortalBlockToPage(prev, blockId, targetPageId));
    setActivePageId(targetPageId);
    // Si el destino ya tenía ese id, el helper renombra el movido.
    setSelectedId(
      target.blocks.some((b) => b.id === blockId)
        ? nextGuestPortalBlockId(target.blocks, moved.type)
        : blockId,
    );
    setFormError(null);
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /**
   * Sube el archivo del bloque foto/pdf a `{hotelId}/portal/` vía la ruta
   * compartida `/api/upload` (Paquete 26, M3) y pega la URL pública en el
   * bloque. El archivo queda publicado en el portal recién al guardar el
   * diseño; quitar el bloque después NO borra el archivo (baja lógica).
   */
  async function onUploadFile(file: File | undefined, kind: "image" | "pdf") {
    if (!file || !selected) return;
    const blockId = selected.id;
    setUploadError(null);
    if (kind === "pdf" && file.size > MAX_PDF_BYTES) {
      setUploadError({ blockId, message: "El PDF supera los 10 MB." });
      return;
    }
    if (kind === "image" && file.size > MAX_UPLOAD_BYTES) {
      setUploadError({ blockId, message: "La foto supera los 5 MB." });
      return;
    }
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("bucket", "website");
      fd.set("kind", kind);
      fd.set("hotelId", hotelId);
      fd.set("subdir", "portal");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as {
        url?: string;
        path?: string;
        error?: string;
      };
      if (!res.ok || !json.url) {
        throw new Error(json.error ?? "No se pudo subir el archivo.");
      }
      patchBlock(
        blockId,
        kind === "pdf"
          ? { url: json.url, name: file.name, size: file.size }
          : { url: json.url },
      );
    } catch (e) {
      setUploadError({
        blockId,
        message: e instanceof Error ? e.message : "No se pudo subir el archivo.",
      });
    } finally {
      setUploading(null);
    }
  }

  function patchBlock(id: string, patch: Record<string, unknown>) {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? ({ ...b, ...patch } as GuestPortalBlock) : b)),
    );
    setFormError(null);
  }

  function onAdd(type: NewGuestPortalBlockType) {
    if (blocks.length >= 30) {
      setFormError("La página ya tiene el máximo de 30 bloques.");
      return;
    }
    // El id es único en todo el layout (mover entre páginas no debe colisionar).
    const id = nextGuestPortalBlockId(pages.flatMap((p) => p.blocks), type);
    setBlocks((prev) => [...prev, newGuestPortalBlock(type, id)]);
    setSelectedId(id);
    setPageEditing(false);
    setMobileEditorOpen(true);
    setShowAdd(false);
    setFormError(null);
  }

  function onDelete(id: string) {
    const next = removeGuestPortalBlock(blocks, id);
    setBlocks(next);
    setConfirmDeleteId(null);
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? null);
      setMobileEditorOpen(false);
    }
  }

  function reorderBlocksTo(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setBlocks((prev) => {
      const from = prev.findIndex((b) => b.id === dragId);
      const to = prev.findIndex((b) => b.id === targetId);
      if (from < 0 || to < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  function selectBlockAndScroll(id: string) {
    setSelectedId(id);
    setPageEditing(false);
    setMobileTab("bloques");
    setMobileEditorOpen(true);
    window.setTimeout(() => {
      document
        .getElementById("portal-block-editor")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  }

  function onSubmit(e: React.FormEvent) {
    const parsed = guestPortalLayoutSchema.safeParse(layoutToSave);
    if (!parsed.success) {
      e.preventDefault();
      const issue = parsed.error.issues[0];
      setFormError(
        `Revisá el diseño: ${issue?.path.join(" ")} ${issue?.message ?? "hay datos inválidos"}`.trim(),
      );
      return;
    }
    setUndoSnapshot(null);
    setSaving(true);
  }

  const previewBlocks = blocks.filter((b) => b.visible);

  return (
    <div data-testid="guest-portal-editor" className="mt-4">
      <form action={saveGuestPortalLayout} onSubmit={onSubmit} className="pb-28 lg:pb-0">
        <input type="hidden" name="hotelId" value={hotelId} />
        <input type="hidden" name="layout" value={layoutJson} />

        {!canManage && (
          <p className="mb-4 rounded-[var(--por-radius-card,18px)] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Tenés permiso de lectura: quien administra la configuración puede guardar los cambios.
          </p>
        )}

        <div className="mb-4 hidden items-center justify-end gap-2 lg:flex">
          {dirty && (
            <span
              data-testid="portal-editor-dirty"
              className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900"
            >
              Cambios sin guardar
            </span>
          )}
          {guestUrl && (
            <a href={guestUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "lg")}>
              Ver como huésped
            </a>
          )}
          {canManage && (
            <button type="submit" disabled={saving} className={buttonClass("primary", "lg")}>
              {saving ? "Guardando…" : "Guardar diseño del portal"}
            </button>
          )}
        </div>

        <div className="mb-4 flex rounded-full bg-stone-100 p-1 lg:hidden" role="group" aria-label="Vista del editor">
          {(
            [
              ["bloques", "Bloques"],
              ["vista", "Vista previa"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mobileTab === value}
              onClick={() => setMobileTab(value)}
              className={`min-h-11 flex-1 rounded-full px-3 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                mobileTab === value
                  ? "bg-[var(--por-accent,#134E48)] text-white shadow-sm"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)_340px]">
        <div className={`${mobileTab === "vista" ? "hidden lg:block" : ""} min-w-0`}>
          <div data-testid="portal-pages-tabs" className="mb-3">
            <div className="flex flex-wrap items-center gap-2">
              {pages.map((page, index) => {
                const pageName = page.name_es.trim() || "Página";
                const isActive = page.id === activePage.id;
                return (
                  <span
                    key={page.id}
                    data-testid="portal-page-tab-wrap"
                    data-page-id={page.id}
                    className="inline-flex items-center gap-1"
                  >
                    <button
                      type="button"
                      data-testid="portal-page-tab"
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => {
                        setActivePageId(page.id);
                        setSelectedId(page.blocks[0]?.id ?? null);
                      }}
                      className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-medium transition-colors ${
                        isActive
                          ? "border-brand-800 bg-brand-800 text-white"
                          : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                      }`}
                    >
                      {pageName}
                    </button>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          disabled={index === 0}
                          aria-label={`Mover página ${pageName} a la izquierda`}
                          onClick={() =>
                            setPages((prev) => moveGuestPortalPage(prev, page.id, -1))
                          }
                          className={touchButton}
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          disabled={index === pages.length - 1}
                          aria-label={`Mover página ${pageName} a la derecha`}
                          onClick={() =>
                            setPages((prev) => moveGuestPortalPage(prev, page.id, 1))
                          }
                          className={touchButton}
                        >
                          →
                        </button>
                        {index > 0 && (
                          <button
                            type="button"
                            aria-label={`Borrar página ${pageName}`}
                            onClick={() => setConfirmDeletePageId(page.id)}
                            className="inline-flex min-h-11 items-center rounded-lg border border-red-300 bg-white px-2 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            Borrar página
                          </button>
                        )}
                      </>
                    )}
                  </span>
                );
              })}
              {canManage && pages.length < 5 && (
                <button
                  type="button"
                  onClick={onAddPage}
                  className="inline-flex min-h-11 items-center rounded-full border border-dashed border-stone-400 bg-white px-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                >
                  ＋ Página
                </button>
              )}
            </div>

            {confirmDeletePageId &&
              (() => {
                const page = pages.find((p) => p.id === confirmDeletePageId);
                if (!page) return null;
                const pageName = page.name_es.trim() || "Página";
                return (
                  <div
                    data-testid="portal-page-delete-confirm"
                    className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2"
                  >
                    <p className="text-sm text-red-900">
                      ¿Borrar la página «{pageName}»?
                      {page.blocks.length > 0
                        ? ` Sus ${page.blocks.length} bloques pasan a la primera página.`
                        : " No tiene bloques."}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => onDeletePage(page.id)}
                        className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 text-sm font-semibold text-white"
                      >
                        Sí, borrar página
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePageId(null)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-700"
                      >
                        No, volver
                      </button>
                    </div>
                  </div>
                );
              })()}

          </div>

          {canManage && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowTemplates((v) => !v);
                  setConfirmApply(false);
                }}
                aria-expanded={showTemplates}
                className={buttonClass("secondary", "lg")}
              >
                Cambiar plantilla
              </button>
              <button
                type="button"
                onClick={() => {
                  setPageEditing(true);
                  setMobileEditorOpen(true);
                }}
                className="inline-flex min-h-11 items-center rounded-[var(--por-radius-btn-lg,16px)] px-3 text-sm font-bold text-[var(--por-accent,#134E48)] underline-offset-2 hover:underline"
              >
                Editar página
              </button>
              {undoSnapshot && (
                <>
                  <span className="text-sm text-stone-600">
                    Plantilla aplicada sin guardar.
                  </span>
                  <button
                    type="button"
                    data-testid="portal-template-undo"
                    onClick={undoTemplate}
                    className="inline-flex min-h-11 items-center rounded-lg border border-amber-400 bg-amber-50 px-3 text-sm font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Deshacer
                  </button>
                </>
              )}
            </div>
          )}

          {showTemplates && canManage && (
            <section
              data-testid="portal-templates-panel"
              className="fixed inset-0 z-50 overflow-y-auto bg-[var(--por-bg,#F7F7F5)] p-4 lg:static lg:mb-4 lg:overflow-visible lg:rounded-[var(--por-radius-card,18px)] lg:border lg:border-[var(--por-line,#E4E4DF)] lg:bg-[var(--por-surface,#FFFFFF)] lg:p-4 lg:shadow-sm"
            >
              <div className="flex items-center justify-between gap-3 lg:hidden">
                <h3 className="por-display text-xl font-extrabold text-[var(--por-ink,#1C2624)]">
                  Cambiar plantilla
                </h3>
                <button
                  type="button"
                  aria-label="Cerrar plantillas"
                  onClick={() => setShowTemplates(false)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--por-radius-btn,12px)] border border-[var(--por-line,#E4E4DF)] bg-white text-lg font-bold"
                >
                  ×
                </button>
              </div>
              <h3 className="hidden text-sm font-semibold text-stone-900 lg:block">Plantillas del portal</h3>
              <p className="mt-1 text-xs text-stone-600">
                Elegí una y mirá cómo quedan sus páginas. Al aplicar se conserva
                lo ya cargado en horarios, reglas, PDF y wifi.
              </p>
              <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
                <ul className="space-y-2">
                  {templates.map((tpl) => (
                    <li key={tpl.id}>
                      <button
                        type="button"
                        aria-pressed={tpl.id === selectedTemplate?.id}
                        onClick={() => {
                          setSelectedTemplateId(tpl.id);
                          setTemplatePageIdx(0);
                          setConfirmApply(false);
                        }}
                        className={`w-full rounded-2xl border bg-white p-3 text-left transition-colors ${
                          tpl.id === selectedTemplate?.id
                            ? "border-brand-800 shadow-sm"
                            : "border-stone-200 hover:border-stone-400"
                        }`}
                      >
                        <span className="block text-sm font-semibold text-stone-900">{tpl.name}</span>
                        <span className="mt-0.5 block text-xs text-stone-600">{tpl.description}</span>
                        <span className="mt-1 block text-xs text-stone-500">
                          {tpl.layout.pages.length === 1
                            ? "1 página"
                            : `${tpl.layout.pages.length} páginas: ${tpl.layout.pages.map((p) => p.name_es).join(" · ")}`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div>
                  {selectedTemplate && selectedTemplate.layout.pages.length > 1 && (
                    <div
                      className="mb-2 flex flex-wrap justify-center gap-1.5"
                      role="group"
                      aria-label="Página de la plantilla a previsualizar"
                    >
                      {selectedTemplate.layout.pages.map((page, idx) => (
                        <button
                          key={page.id}
                          type="button"
                          aria-pressed={idx === templatePageIdx}
                          onClick={() => setTemplatePageIdx(idx)}
                          className={`inline-flex min-h-11 items-center rounded-full border px-3 text-xs font-medium transition-colors ${
                            idx === templatePageIdx
                              ? "border-brand-800 bg-brand-800 text-white"
                              : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                          }`}
                        >
                          {page.name_es}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="mx-auto w-[340px] max-w-full rounded-[1.6rem] border border-stone-300 bg-stone-900 p-2 shadow-sm">
                    <div
                      data-testid="portal-template-preview"
                      aria-hidden="true"
                      className="max-h-[420px] space-y-4 overflow-y-auto rounded-[1.2rem] bg-[#faf7f2] px-4 py-5"
                    >
                      {selectedTemplate?.layout.pages[templatePageIdx]?.blocks
                        .filter((b) => b.visible)
                        .map((block) => (
                          <PortalBlockView key={block.id} block={block} ctx={previewCtx} />
                        ))}
                    </div>
                  </div>
                </div>
              </div>

              {confirmApply && selectedTemplate ? (
                <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3">
                  <p className="text-sm text-amber-900">
                    Al aplicar «{selectedTemplate.name}» cambia el orden de los bloques y
                    se reemplazan los bloques propios (textos, fotos y enlaces). Se
                    conserva lo ya cargado en horarios, reglas, PDF y wifi. Podés
                    deshacer hasta guardar el diseño.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => applyTemplate(selectedTemplate)}
                      className="inline-flex min-h-11 items-center rounded-lg bg-stone-900 px-4 text-sm font-semibold text-white"
                    >
                      Sí, aplicar plantilla
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmApply(false)}
                      className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-stone-700"
                    >
                      No, volver
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!selectedTemplate}
                    onClick={() => setConfirmApply(true)}
                    className="inline-flex min-h-11 items-center rounded-lg bg-stone-900 px-4 text-sm font-semibold text-white disabled:opacity-40"
                  >
                    Aplicar plantilla
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTemplates(false)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-stone-700"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </section>
          )}

          <ul className="space-y-2">
            {blocks.map((block, index) => {
              const title = pickLocalized(block.title_es, block.title_en, "es") ?? TYPE_LABEL[block.type];
              const isSelected = block.id === selectedId;
              const confirmingDelete = confirmDeleteId === block.id;
              return (
                <li
                  key={block.id}
                  data-testid="portal-block-row"
                  data-block-id={block.id}
                  data-block-type={block.type}
                  onClick={() => setSelectedId(block.id)}
                  draggable={canManage}
                  onDragStart={(e) => {
                    setDragId(block.id);
                    e.dataTransfer.setData("text/plain", block.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setDragOverId(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDragOverId(block.id);
                  }}
                  onDragLeave={() =>
                    setDragOverId((cur) => (cur === block.id ? null : cur))
                  }
                  onDrop={(e) => {
                    e.preventDefault();
                    reorderBlocksTo(block.id);
                    setDragId(null);
                    setDragOverId(null);
                  }}
                  className={`rounded-[var(--por-radius-card,18px)] border bg-[var(--por-surface,#FFFFFF)] p-3 shadow-sm transition-colors ${
                    isSelected
                      ? "border-[var(--por-accent,#134E48)] ring-1 ring-[var(--por-accent,#134E48)]"
                      : "border-[var(--por-line,#E4E4DF)]"
                  } ${dragOverId === block.id && dragId !== block.id ? "ring-2 ring-brand-800" : ""} ${
                    dragId === block.id ? "opacity-60" : ""
                  } ${!block.visible ? "opacity-70" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden="true"
                      title="Arrastrar para reordenar (o usá Subir/Bajar)"
                      className="hidden cursor-grab px-1 text-stone-400 select-none lg:block"
                    >
                      ⠿
                    </span>
                    <span aria-hidden="true" className="text-base">
                      {TYPE_ICON[block.type]}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(block.id);
                      }}
                      aria-label={`Editar bloque ${title}`}
                      className="min-h-11 min-w-0 flex-1 text-left"
                    >
                      <span className="block truncate text-sm font-bold text-[var(--por-ink,#1C2624)]">{title}</span>
                      <span className="block text-xs text-[var(--por-muted,#5C6663)]">{TYPE_LABEL[block.type]}</span>
                    </button>
                    {block.type === "pin" && (
                      <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">
                        Fijo
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={!canManage || index === 0}
                      aria-label={`Subir bloque ${title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setBlocks((prev) => moveGuestPortalBlock(prev, block.id, -1));
                      }}
                      className={touchButton}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={!canManage || index === blocks.length - 1}
                      aria-label={`Bajar bloque ${title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setBlocks((prev) => moveGuestPortalBlock(prev, block.id, 1));
                      }}
                      className={touchButton}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      disabled={!canManage || block.type === "pin"}
                      aria-pressed={block.visible}
                      aria-label={`${block.visible ? "Ocultar" : "Mostrar"} bloque ${title}`}
                      title={block.type === "pin" ? "El código de cargo no se puede ocultar" : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        setBlocks((prev) => setGuestPortalBlockVisible(prev, block.id, !block.visible));
                      }}
                      className={`${touchButton} px-3 text-xs font-bold ${block.visible ? "" : "bg-stone-100 text-stone-500"}`}
                    >
                      {block.type === "pin" ? "Fijo" : block.visible ? "Ocultar" : "Mostrar"}
                    </button>
                    {isDeletableGuestPortalBlock(block) && (
                      <button
                        type="button"
                        disabled={!canManage}
                        aria-label={`Borrar bloque ${title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(block.id);
                        }}
                        className="hidden min-h-11 items-center rounded-lg border border-red-300 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 lg:inline-flex"
                      >
                        Borrar
                      </button>
                    )}
                  </div>
                  {confirmingDelete && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                      <p className="text-sm text-red-900">¿Borrar este bloque?</p>
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(block.id);
                        }}
                        className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 text-sm font-semibold text-white"
                      >
                        Sí, borrar
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-700"
                      >
                        No
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {canManage && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setShowAdd((v) => !v)}
                aria-expanded={showAdd}
                className="flex min-h-[var(--por-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--por-radius-btn-lg,16px)] border border-[var(--por-accent,#134E48)] bg-white px-4 text-base font-bold text-[var(--por-accent,#134E48)] shadow-sm outline-none transition-colors hover:bg-[var(--por-accent-soft,#E7EFED)] focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                ＋ Agregar bloque
              </button>
              {showAdd && (
                <>
                  <button
                    type="button"
                    aria-hidden="true"
                    tabIndex={-1}
                    onClick={() => setShowAdd(false)}
                    className="fixed inset-0 z-40 bg-stone-900/40 lg:hidden"
                  />
                  <div className="fixed inset-x-3 bottom-3 z-50 rounded-[var(--por-radius-card,18px)] border border-[var(--por-line,#E4E4DF)] bg-[var(--por-surface,#FFFFFF)] p-4 shadow-2xl lg:static lg:mt-2 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
                    <div className="mb-3 flex items-center justify-between gap-3 lg:hidden">
                      <h3 className="por-display text-lg font-extrabold text-[var(--por-ink,#1C2624)]">
                        Agregar bloque
                      </h3>
                      <button
                        type="button"
                        aria-label="Cerrar agregar bloque"
                        onClick={() => setShowAdd(false)}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--por-radius-btn,12px)] border border-[var(--por-line,#E4E4DF)] bg-white text-lg font-bold"
                      >
                        ×
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {ADD_OPTIONS.map((option) => (
                        <button
                          key={option.type}
                          type="button"
                          onClick={() => onAdd(option.type)}
                          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--por-radius-btn,12px)] border border-[var(--por-line,#E4E4DF)] bg-white px-4 text-sm font-bold text-[var(--por-ink,#1C2624)] hover:bg-[var(--por-accent-soft,#E7EFED)]"
                        >
                          <span aria-hidden="true">{option.icon}</span>
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

        </div>

        {pageEditing && canManage ? (
          <section
            id="portal-page-editor"
            data-testid="portal-page-editor"
            className="fixed inset-0 z-50 overflow-y-auto bg-[var(--por-bg,#F7F7F5)] p-4 lg:static lg:overflow-visible lg:rounded-[var(--por-radius-card,18px)] lg:border lg:border-[var(--por-line,#E4E4DF)] lg:bg-[var(--por-surface,#FFFFFF)] lg:p-5 lg:shadow-sm"
          >
            <div className="mb-4 flex items-start gap-3 lg:mb-3">
              <button
                type="button"
                aria-label="Volver a bloques"
                onClick={() => {
                  setPageEditing(false);
                  setMobileEditorOpen(false);
                }}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--por-radius-btn,12px)] border border-[var(--por-line,#E4E4DF)] bg-white text-lg font-bold lg:hidden"
              >
                ‹
              </button>
              <div className="min-w-0 flex-1">
                <h3 className="por-display text-xl font-extrabold text-[var(--por-ink,#1C2624)]">
                  Página {pickLocalized(activePage.name_es, activePage.name_en, "es") ?? "Página"}
                </h3>
                <p className="text-[13px] text-[var(--por-muted,#5C6663)]">
                  Al borrar una página, sus bloques pasan a la primera.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPageEditing(false)}
                className="hidden min-h-11 shrink-0 items-center rounded-[var(--por-radius-btn,12px)] border border-[var(--por-line,#E4E4DF)] bg-white px-3 text-sm font-bold lg:inline-flex"
              >
                Listo
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre de la página (español)" htmlFor="portal-active-page-name-es">
                <input
                  id="portal-active-page-name-es"
                  className={`${inputClass} min-h-11`}
                  value={activePage.name_es}
                  maxLength={80}
                  onChange={(e) =>
                    setPages((prev) =>
                      prev.map((p) =>
                        p.id === activePage.id ? { ...p, name_es: e.target.value } : p,
                      ),
                    )
                  }
                />
              </Field>
              <Field label="Nombre de la página (inglés, opcional)" htmlFor="portal-active-page-name-en">
                <input
                  id="portal-active-page-name-en"
                  className={`${inputClass} min-h-11`}
                  value={activePage.name_en ?? ""}
                  maxLength={80}
                  placeholder="Opcional"
                  onChange={(e) =>
                    setPages((prev) =>
                      prev.map((p) =>
                        p.id === activePage.id
                          ? { ...p, name_en: e.target.value ? e.target.value : undefined }
                          : p,
                      ),
                    )
                  }
                />
              </Field>
            </div>
            <div className="sticky bottom-0 -mx-4 mt-6 border-t border-[var(--por-line,#E4E4DF)] bg-white p-3 lg:hidden">
              <button
                type="button"
                onClick={() => {
                  setPageEditing(false);
                  setMobileEditorOpen(false);
                }}
                className="min-h-[var(--por-primary-h,56px)] w-full rounded-[var(--por-radius-btn-lg,16px)] bg-[var(--por-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm"
              >
                Listo
              </button>
            </div>
          </section>
        ) : selected ? (
            <section
              id="portal-block-editor"
              data-testid="portal-block-editor"
              className={`${mobileEditorOpen ? "" : "hidden "}fixed inset-0 z-50 overflow-y-auto bg-[var(--por-bg,#F7F7F5)] p-4 lg:static lg:block lg:overflow-visible lg:rounded-[var(--por-radius-card,18px)] lg:border lg:border-[var(--por-line,#E4E4DF)] lg:bg-[var(--por-surface,#FFFFFF)] lg:p-5 lg:shadow-sm`}
            >
              <div className="mb-3 flex items-start gap-3 lg:hidden">
                <button
                  type="button"
                  aria-label="Volver a bloques"
                  onClick={() => setMobileEditorOpen(false)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--por-radius-btn,12px)] border border-[var(--por-line,#E4E4DF)] bg-white text-lg font-bold"
                >
                  ‹
                </button>
                <div className="min-w-0">
                  <h3 className="por-display truncate text-xl font-extrabold text-[var(--por-ink,#1C2624)]">
                    {TYPE_LABEL[selected.type]}
                  </h3>
                  <p className="text-[13px] text-[var(--por-muted,#5C6663)]">Bloque del portal</p>
                </div>
              </div>
              <h3 className="hidden text-sm font-semibold text-stone-900 lg:block">
                Editar bloque: {TYPE_LABEL[selected.type]}
              </h3>

              {(selected.type === "horarios" || selected.type === "info" || selected.type === "reglas") && (
                <p className="mt-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-700">
                  El contenido se carga en Configuración → Check-in y portal:{" "}
                  <a href="#informacion-huespedes" className="font-medium text-brand-800 underline">
                    ir a cargar el contenido
                  </a>
                  .
                </p>
              )}
              {selected.type === "pin" && (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  Bloque fijo: siempre visible para el titular y nunca para acompañantes.
                </p>
              )}
              {selected.type === "checkin" && (
                <p className="mt-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-700">
                  El huésped completa sus datos personales y ve su QR. Para quien acompaña
                  se muestra solo el pase QR.
                </p>
              )}
              {selected.type === "agenda" && (
                <p className="mt-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-700">
                  Las actividades se cargan desde la agenda pública del hotel.
                </p>
              )}

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="Título (español)" htmlFor="portal-block-title-es">
                  <input
                    id="portal-block-title-es"
                    className={`${inputClass} min-h-11`}
                    value={selected.title_es}
                    disabled={!canManage}
                    maxLength={120}
                    onChange={(e) => patchBlock(selected.id, { title_es: e.target.value })}
                  />
                </Field>
                <Field label="Título (inglés, opcional)" htmlFor="portal-block-title-en">
                  <input
                    id="portal-block-title-en"
                    className={`${inputClass} min-h-11`}
                    value={selected.title_en ?? ""}
                    disabled={!canManage}
                    maxLength={120}
                    placeholder="Opcional"
                    onChange={(e) =>
                      patchBlock(selected.id, {
                        title_en: e.target.value ? e.target.value : undefined,
                      })
                    }
                  />
                </Field>
              </div>

              {selected.type === "texto" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Texto (español)" htmlFor="portal-block-body-es">
                    <textarea
                      id="portal-block-body-es"
                      rows={4}
                      className={inputClass}
                      value={selected.body_es}
                      disabled={!canManage}
                      maxLength={4000}
                      onChange={(e) => patchBlock(selected.id, { body_es: e.target.value })}
                    />
                  </Field>
                  <Field label="Texto (inglés, opcional)" htmlFor="portal-block-body-en">
                    <textarea
                      id="portal-block-body-en"
                      rows={4}
                      className={inputClass}
                      value={selected.body_en ?? ""}
                      disabled={!canManage}
                      maxLength={4000}
                      placeholder="Opcional"
                      onChange={(e) =>
                        patchBlock(selected.id, { body_en: e.target.value ? e.target.value : undefined })
                      }
                    />
                  </Field>
                </div>
              )}

              {selected.type === "wifi" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Red wifi" htmlFor="portal-block-wifi-network">
                    <input
                      id="portal-block-wifi-network"
                      className={`${inputClass} min-h-11`}
                      value={selected.network}
                      disabled={!canManage}
                      maxLength={120}
                      placeholder="HotelWifi"
                      onChange={(e) => patchBlock(selected.id, { network: e.target.value })}
                    />
                  </Field>
                  <Field label="Clave wifi" htmlFor="portal-block-wifi-password">
                    <input
                      id="portal-block-wifi-password"
                      className={`${inputClass} min-h-11`}
                      value={selected.password}
                      disabled={!canManage}
                      maxLength={200}
                      onChange={(e) => patchBlock(selected.id, { password: e.target.value })}
                    />
                  </Field>
                  <p className="text-xs text-stone-500 sm:col-span-2">
                    La clave se muestra solo durante la estadía.
                  </p>
                </div>
              )}

              {selected.type === "enlace" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Texto del botón (español)" htmlFor="portal-block-link-label-es">
                    <input
                      id="portal-block-link-label-es"
                      className={`${inputClass} min-h-11`}
                      value={selected.label_es}
                      disabled={!canManage}
                      maxLength={120}
                      placeholder="Reservar un masaje"
                      onChange={(e) => patchBlock(selected.id, { label_es: e.target.value })}
                    />
                  </Field>
                  <Field label="Texto del botón (inglés, opcional)" htmlFor="portal-block-link-label-en">
                    <input
                      id="portal-block-link-label-en"
                      className={`${inputClass} min-h-11`}
                      value={selected.label_en ?? ""}
                      disabled={!canManage}
                      maxLength={120}
                      placeholder="Opcional"
                      onChange={(e) =>
                        patchBlock(selected.id, { label_en: e.target.value ? e.target.value : undefined })
                      }
                    />
                  </Field>
                  <Field label="Dirección del enlace" htmlFor="portal-block-link-url" help="Debe empezar con https://, tel: o https://wa.me/">
                    <input
                      id="portal-block-link-url"
                      className={`${inputClass} min-h-11`}
                      value={selected.url}
                      disabled={!canManage}
                      maxLength={2048}
                      placeholder="https://…"
                      onChange={(e) => patchBlock(selected.id, { url: e.target.value })}
                    />
                  </Field>
                </div>
              )}

              {selected.type === "telefonos" && (
                <div className="mt-3 space-y-3">
                  {selected.items.map((item, i) => (
                    <div key={i} className="grid gap-3 rounded-lg border border-stone-200 p-3 sm:grid-cols-3">
                      <Field label={`Nombre ${i + 1} (español)`} htmlFor={`portal-block-phone-label-${i}`}>
                        <input
                          id={`portal-block-phone-label-${i}`}
                          className={`${inputClass} min-h-11`}
                          value={item.label_es}
                          disabled={!canManage}
                          maxLength={120}
                          placeholder="Recepción"
                          onChange={(e) =>
                            patchBlock(selected.id, {
                              items: selected.items.map((it, j) =>
                                j === i ? { ...it, label_es: e.target.value } : it,
                              ),
                            })
                          }
                        />
                      </Field>
                      <Field label={`Nombre ${i + 1} (inglés, opcional)`} htmlFor={`portal-block-phone-label-en-${i}`}>
                        <input
                          id={`portal-block-phone-label-en-${i}`}
                          className={`${inputClass} min-h-11`}
                          value={item.label_en ?? ""}
                          disabled={!canManage}
                          maxLength={120}
                          placeholder="Opcional"
                          onChange={(e) =>
                            patchBlock(selected.id, {
                              items: selected.items.map((it, j) =>
                                j === i
                                  ? { ...it, label_en: e.target.value ? e.target.value : undefined }
                                  : it,
                              ),
                            })
                          }
                        />
                      </Field>
                      <Field label={`Teléfono ${i + 1}`} htmlFor={`portal-block-phone-${i}`}>
                        <input
                          id={`portal-block-phone-${i}`}
                          className={`${inputClass} min-h-11`}
                          value={item.phone}
                          disabled={!canManage}
                          maxLength={30}
                          placeholder="+54 9 11 5555 0000"
                          onChange={(e) =>
                            patchBlock(selected.id, {
                              items: selected.items.map((it, j) =>
                                j === i ? { ...it, phone: e.target.value } : it,
                              ),
                            })
                          }
                        />
                      </Field>
                    </div>
                  ))}
                  {canManage && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={selected.items.length >= 10}
                        onClick={() =>
                          patchBlock(selected.id, {
                            items: [...selected.items, { label_es: "", phone: "" }],
                          })
                        }
                        className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-700 disabled:opacity-40"
                      >
                        ＋ Agregar teléfono
                      </button>
                      <button
                        type="button"
                        disabled={selected.items.length <= 1}
                        onClick={() =>
                          patchBlock(selected.id, { items: selected.items.slice(0, -1) })
                        }
                        className="inline-flex min-h-11 items-center rounded-lg border border-red-300 bg-white px-3 text-sm font-medium text-red-700 disabled:opacity-40"
                      >
                        Quitar último teléfono
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selected.type === "foto" && (
                <div className="mt-3">
                  {canManage && (
                    <label
                      className={`${buttonClass("secondary", "lg")} cursor-pointer ${uploading ? "pointer-events-none opacity-50" : ""}`}
                    >
                      {uploading === "image"
                        ? "Subiendo…"
                        : selected.url && selected.url !== "https://"
                          ? "Reemplazar foto"
                          : "Subir foto"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        disabled={uploading !== null}
                        onChange={(e) => {
                          void onUploadFile(e.target.files?.[0], "image");
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  {selected.url.startsWith("https://") && selected.url !== "https://" && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      data-testid="portal-foto-thumb"
                      src={selected.url}
                      alt={selected.alt_es ?? ""}
                      className="mt-3 w-full rounded-2xl object-cover"
                    />
                  )}
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Dirección de la foto (https://…)" htmlFor="portal-block-foto-url" help="Subila con el botón de arriba o pegá una dirección https://. Se adapta al ancho del celular.">
                      <input
                        id="portal-block-foto-url"
                        className={`${inputClass} min-h-11`}
                        value={selected.url}
                        disabled={!canManage}
                        maxLength={2048}
                        onChange={(e) => patchBlock(selected.id, { url: e.target.value })}
                      />
                    </Field>
                    <Field label="Texto alternativo (español)" htmlFor="portal-block-foto-alt">
                      <input
                        id="portal-block-foto-alt"
                        className={`${inputClass} min-h-11`}
                        value={selected.alt_es ?? ""}
                        disabled={!canManage}
                        maxLength={300}
                        placeholder="Fachada del hotel"
                        onChange={(e) =>
                          patchBlock(selected.id, { alt_es: e.target.value ? e.target.value : undefined })
                        }
                      />
                    </Field>
                    <Field label="Texto alternativo (inglés, opcional)" htmlFor="portal-block-foto-alt-en">
                      <input
                        id="portal-block-foto-alt-en"
                        className={`${inputClass} min-h-11`}
                        value={selected.alt_en ?? ""}
                        disabled={!canManage}
                        maxLength={300}
                        placeholder="Opcional"
                        onChange={(e) =>
                          patchBlock(selected.id, { alt_en: e.target.value ? e.target.value : undefined })
                        }
                      />
                    </Field>
                  </div>
                </div>
              )}

              {selected.type === "pdf" && (
                <div className="mt-3">
                  {canManage && (
                    <label
                      className={`${buttonClass("secondary", "lg")} cursor-pointer ${uploading ? "pointer-events-none opacity-50" : ""}`}
                    >
                      {uploading === "pdf"
                        ? "Subiendo…"
                        : selected.url && selected.url !== "https://"
                          ? "Reemplazar PDF"
                          : "Subir PDF"}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="sr-only"
                        disabled={uploading !== null}
                        onChange={(e) => {
                          void onUploadFile(e.target.files?.[0], "pdf");
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  {(selected.name || selected.size != null) && (
                    <p className="mt-2 text-sm text-stone-600">
                      Archivo:{" "}
                      <span className="font-medium text-stone-800">{selected.name ?? "PDF"}</span>
                      {selected.size != null && <> · {formatPdfSize(selected.size, "es")}</>}
                      {selected.url.startsWith("https://") && selected.url !== "https://" && (
                        <>
                          {" · "}
                          <a
                            href={selected.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-brand-800 underline"
                          >
                            Ver PDF
                          </a>
                        </>
                      )}
                    </p>
                  )}
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Texto del botón (español)" htmlFor="portal-block-pdf-label-es">
                      <input
                        id="portal-block-pdf-label-es"
                        className={`${inputClass} min-h-11`}
                        value={selected.label_es}
                        disabled={!canManage}
                        maxLength={120}
                        placeholder="Reglas del hotel (PDF)"
                        onChange={(e) => patchBlock(selected.id, { label_es: e.target.value })}
                      />
                    </Field>
                    <Field label="Texto del botón (inglés, opcional)" htmlFor="portal-block-pdf-label-en">
                      <input
                        id="portal-block-pdf-label-en"
                        className={`${inputClass} min-h-11`}
                        value={selected.label_en ?? ""}
                        disabled={!canManage}
                        maxLength={120}
                        placeholder="Opcional"
                        onChange={(e) =>
                          patchBlock(selected.id, { label_en: e.target.value ? e.target.value : undefined })
                        }
                      />
                    </Field>
                    <Field label="Dirección del PDF (https://…)" htmlFor="portal-block-pdf-url" help="Máx. 10 MB. Subilo con el botón de arriba o pegá una dirección https://.">
                      <input
                        id="portal-block-pdf-url"
                        className={`${inputClass} min-h-11`}
                        value={selected.url}
                        disabled={!canManage}
                        maxLength={2048}
                        onChange={(e) => patchBlock(selected.id, { url: e.target.value })}
                      />
                    </Field>
                  </div>
                </div>
              )}

              {uploadError && uploadError.blockId === selected.id && (
                <p
                  role="alert"
                  data-testid="portal-upload-error"
                  className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
                >
                  {uploadError.message}
                </p>
              )}

              {selected.type !== "pin" && selected.type !== "checkin" && (
                <label className="mt-4 flex min-h-11 items-center gap-2 text-sm text-stone-700">
                  <input
                    type="checkbox"
                    checked={selected.for_companions}
                    disabled={!canManage}
                    onChange={(e) =>
                      patchBlock(selected.id, { for_companions: e.target.checked })
                    }
                    className="h-5 w-5 accent-stone-900"
                  />
                  Visible para acompañantes
                </label>
              )}
              {selected.type === "checkin" && (
                <p className="mt-3 text-xs text-stone-500">
                  El pase QR siempre está visible para acompañantes; el PIN y los datos
                  personales nunca.
                </p>
              )}

              {canManage && pages.length > 1 && (
                <label className="mt-4 block max-w-xs text-sm text-stone-700">
                  Mover a otra página
                  <select
                    value=""
                    onChange={(e) => onMoveBlockToPage(selected.id, e.target.value)}
                    className={`${inputClass} mt-1 min-h-11`}
                  >
                    <option value="">Elegir página…</option>
                    {pages
                      .filter((p) => p.id !== activePage.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name_es.trim() || "Página"}
                        </option>
                      ))}
                  </select>
                </label>
              )}

              {canManage && isDeletableGuestPortalBlock(selected) && (
                <div className="mt-5">
                  {confirmDeleteId === selected.id ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                      <p className="text-sm text-red-900">¿Borrar este bloque?</p>
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => onDelete(selected.id)}
                        className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 text-sm font-semibold text-white"
                      >
                        Sí, borrar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium text-stone-700"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => setConfirmDeleteId(selected.id)}
                      className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-red-700 underline-offset-2 hover:underline disabled:opacity-40"
                    >
                      Borrar bloque
                    </button>
                  )}
                </div>
              )}

              <div className="sticky bottom-0 -mx-4 mt-6 border-t border-[var(--por-line,#E4E4DF)] bg-white p-3 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileEditorOpen(false)}
                  className="min-h-[var(--por-primary-h,56px)] w-full rounded-[var(--por-radius-btn-lg,16px)] bg-[var(--por-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm"
                >
                  Listo
                </button>
              </div>
            </section>
          ) : (
            <div className="hidden items-center justify-center rounded-[var(--por-radius-card,18px)] border border-dashed border-[var(--por-line,#E4E4DF)] bg-[var(--por-surface,#FFFFFF)] p-8 text-center text-sm text-[var(--por-muted,#5C6663)] lg:flex">
              Tocá un bloque de la lista para editarlo.
            </div>
          )}

        <aside className={`${mobileTab === "vista" ? "" : "hidden "}self-start lg:sticky lg:top-4 lg:block`}>
          <h3 className="text-sm font-semibold text-stone-900">Vista previa</h3>
          <p className="mt-1 text-xs text-stone-500">
            Así lo ve el huésped en su celular, con el contenido actual del hotel.
            Tocá un bloque para editarlo; arrastrá para reordenar.
          </p>
          <div
            data-testid="portal-editor-phone"
            className="mx-auto mt-3 w-[340px] max-w-full rounded-[2rem] border border-stone-300 bg-stone-900 p-2.5 shadow-sm"
          >
            <div
              data-testid="portal-editor-preview"
              className="max-h-[640px] space-y-4 overflow-y-auto rounded-[1.6rem] bg-[#faf7f2] px-4 py-5"
            >
              <div>
                <p className="text-sm text-stone-500">{hotelName}</p>
                <p className="text-xl font-semibold tracking-tight text-[var(--site-primary)]">
                  Mi estadía
                </p>
                {bookingCode && (
                  <p className="mt-1 font-mono text-xs text-stone-500">Reserva {bookingCode}</p>
                )}
              </div>
              {previewBlocks.map((block) => (
                <div
                  key={block.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Editar bloque ${pickLocalized(block.title_es, block.title_en, "es") ?? TYPE_LABEL[block.type]}`}
                  onClick={() => selectBlockAndScroll(block.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      selectBlockAndScroll(block.id);
                    }
                  }}
                  draggable={canManage}
                  onDragStart={(e) => {
                    setDragId(block.id);
                    e.dataTransfer.setData("text/plain", block.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setDragOverId(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDragOverId(block.id);
                  }}
                  onDragLeave={() =>
                    setDragOverId((cur) => (cur === block.id ? null : cur))
                  }
                  onDrop={(e) => {
                    e.preventDefault();
                    reorderBlocksTo(block.id);
                    setDragId(null);
                    setDragOverId(null);
                  }}
                  className={`cursor-pointer rounded-2xl transition-shadow ${
                    block.id === selectedId ? "ring-2 ring-brand-800 ring-offset-2" : ""
                  } ${dragOverId === block.id && dragId !== block.id ? "ring-2 ring-brand-500 ring-offset-2" : ""} ${
                    dragId === block.id ? "opacity-60" : ""
                  }`}
                >
                  <PortalBlockView block={block} ctx={previewCtx} />
                </div>
              ))}
              {previewBlocks.length === 0 && (
                <p className="text-sm text-stone-500">Sin bloques visibles.</p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {formError && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {formError}
        </p>
      )}

      {canManage && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--por-line,#E4E4DF)] bg-white p-3 lg:hidden">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[var(--por-primary-h,56px)] w-full rounded-[var(--por-radius-btn-lg,16px)] bg-[var(--por-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm disabled:opacity-50"
          >
            {saving ? "Guardando…" : "Guardar diseño del portal"}
          </button>
        </div>
      )}
      </form>
    </div>
  );
}
