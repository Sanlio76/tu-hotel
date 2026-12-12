"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { SITE_TEMPLATES, type SiteTemplate } from "@/lib/site-templates";
import { SiteVisual } from "@/components/site-visual";
import {
  SITE_FONTS,
  SITE_FONT_COMBOS,
  TITLE_FONT_MIN_SIZE,
} from "@/lib/site-fonts";
import { cloneObjects, newObjectId } from "@/lib/canvas-objects";
import { formatCm } from "@/lib/canvas-units";
import { COALESCE_MS, HISTORY_LIMIT, continuousKey } from "@/lib/editor-history";
import { CAROUSEL_STYLES } from "@/lib/carousel-styles";
import {
  DEFAULT_CANVAS,
  contentPages,
  type Canvas,
  type CanvasObject,
  type CarouselImage,
  type CarouselStyle,
  type PageBoardPosition,
  type SiteLink,
  type SiteType,
  type WebsiteContent,
  type WebsiteNavItem,
  type WebsitePage,
} from "@/lib/website-model";
import { previewChannelName, type PreviewMessage } from "@/lib/site-preview";

import { saveAndPublish, saveDraft, setSitePublished } from "./actions";
import { AssistantPanel } from "./assistant-panel";
import { CanvasEditor } from "./canvas-editor";
import { LinkEditor } from "./link-editor";
import { PagesBoard } from "./pages-board";
import { PagesPanel } from "./pages-panel";
import { movePageOnBoard } from "@/lib/website-board";

const inputClass =
  "w-full rounded border border-stone-300 px-2 py-1 text-xs text-stone-800 outline-none focus:border-brand-800";

/**
 * Reloj del historial. Vive fuera del componente porque solo se usa desde
 * manejadores de eventos (nunca durante el render).
 */
function nowMs(): number {
  return Date.now();
}

/** Sección plegable del panel de propiedades (abierta por defecto). */
function Section({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details
      open={defaultOpen}
      className="group border-t border-stone-200 pt-2 first:border-t-0 first:pt-0"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between py-0.5 text-[11px] font-semibold uppercase text-stone-500 [&::-webkit-details-marker]:hidden">
        {title}
        <span className="text-[10px] text-stone-400 transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="mt-1.5 space-y-2">{children}</div>
    </details>
  );
}

function NumField({
  label,
  value,
  onChange,
  min = 0,
  disabled = false,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
      {label}
      <input
        type="number"
        value={Math.round(value)}
        min={min}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className={`${inputClass} tabular-nums disabled:bg-stone-100 disabled:text-stone-400`}
      />
      {hint && <span className="text-[10px] font-normal tabular-nums text-stone-400">{hint}</span>}
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
      {label}
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full cursor-pointer rounded border border-stone-300"
      />
    </label>
  );
}

function layerLabel(o: CanvasObject): string {
  if (o.type === "text") return (o.text ?? "").split("\n")[0].trim() || "Texto";
  if (o.type === "image") return o.alt?.trim() || "Imagen";
  if (o.type === "carousel") return `Carrusel · ${o.images?.length ?? 0} fotos`;
  if (o.type === "button") return `Botón · ${o.label?.trim() || "Reservar"}`;
  if (o.type === "shape") {
    return o.shape === "ellipse" ? "Elipse" : o.shape === "line" ? "Línea" : "Rectángulo";
  }
  if (o.type === "path") return "Trazo libre";
  return "Widget de reservas";
}

function layerIcon(o: CanvasObject): string {
  if (o.type === "text") return "T";
  if (o.type === "image") return "▣";
  if (o.type === "carousel") return "▥";
  if (o.type === "button") return "▸";
  if (o.type === "shape") return o.shape === "ellipse" ? "◯" : o.shape === "line" ? "╱" : "▭";
  if (o.type === "path") return "✎";
  return "▤";
}

type AlignKind = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Genera un slug único para una página nueva a partir de su título. */
function uniquePageSlug(d: WebsiteContent, title: string, index: number): string {
  const base = slugify(title) || `pagina-${index + 1}`;
  const existing = new Set((d.pages ?? []).map((p) => p.slug));
  let slug = base;
  let n = 2;
  while (existing.has(slug)) slug = `${base}-${n++}`;
  return slug;
}

function AlignIcon({ kind }: { kind: AlignKind }) {
  const bar = "#1c1917";
  const obj = "#a8a29e";
  const shapes: Record<AlignKind, React.ReactNode> = {
    left: (
      <>
        <rect x="1" y="1" width="1.5" height="14" fill={bar} />
        <rect x="5" y="3" width="9" height="3" fill={obj} />
        <rect x="5" y="10" width="6" height="3" fill={obj} />
      </>
    ),
    hcenter: (
      <>
        <rect x="7.25" y="1" width="1.5" height="14" fill={bar} />
        <rect x="3.5" y="3" width="9" height="3" fill={obj} />
        <rect x="5" y="10" width="6" height="3" fill={obj} />
      </>
    ),
    right: (
      <>
        <rect x="13.5" y="1" width="1.5" height="14" fill={bar} />
        <rect x="2" y="3" width="9" height="3" fill={obj} />
        <rect x="5" y="10" width="6" height="3" fill={obj} />
      </>
    ),
    top: (
      <>
        <rect x="1" y="1" width="14" height="1.5" fill={bar} />
        <rect x="3" y="5" width="3" height="9" fill={obj} />
        <rect x="10" y="5" width="3" height="6" fill={obj} />
      </>
    ),
    vcenter: (
      <>
        <rect x="1" y="7.25" width="14" height="1.5" fill={bar} />
        <rect x="3" y="3.5" width="3" height="9" fill={obj} />
        <rect x="10" y="5" width="3" height="6" fill={obj} />
      </>
    ),
    bottom: (
      <>
        <rect x="1" y="13.5" width="14" height="1.5" fill={bar} />
        <rect x="3" y="2" width="3" height="9" fill={obj} />
        <rect x="10" y="5" width="3" height="6" fill={obj} />
      </>
    ),
  };
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {shapes[kind]}
    </svg>
  );
}

function PaintField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const none = !value || value === "none";
  return (
    <div className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
      <div className="flex items-center justify-between">
        <span>{label}</span>
        <label className="flex items-center gap-1 text-[10px] font-normal text-stone-500">
          <input
            type="checkbox"
            checked={none}
            onChange={(e) => onChange(e.target.checked ? "none" : "#134e48")}
          />
          sin
        </label>
      </div>
      <input
        type="color"
        value={none ? "#ffffff" : value}
        disabled={none}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full cursor-pointer rounded border border-stone-300 disabled:opacity-40"
      />
    </div>
  );
}

function TemplatePreview({ tpl }: { tpl: SiteTemplate }) {
  const { canvas } = tpl;
  return (
    <div
      className="relative overflow-hidden rounded-md border border-stone-200"
      style={{
        aspectRatio: `${canvas.width} / ${canvas.height}`,
        height: "100%",
        backgroundColor: canvas.background,
      }}
    >
      {canvas.objects.map((o) => (
        <div
          key={o.id}
          style={{
            position: "absolute",
            left: `${(o.x / canvas.width) * 100}%`,
            top: `${(o.y / canvas.height) * 100}%`,
            width: `${(o.w / canvas.width) * 100}%`,
            height: `${(o.h / canvas.height) * 100}%`,
          }}
        >
          {o.type === "text" ? (
            <div
              style={{
                height: "100%",
                overflow: "hidden",
                color: o.color,
                fontSize: 7,
                lineHeight: 1.1,
                fontWeight: o.bold ? 700 : 400,
                textAlign: o.align,
                whiteSpace: "pre-wrap",
              }}
            >
              {o.text}
            </div>
          ) : o.type === "image" ? (
            o.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={o.url}
                alt={o.alt ?? ""}
                draggable={false}
                loading="lazy"
                style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 2 }}
              />
            ) : (
              <div style={{ width: "100%", height: "100%", background: "#d6d3d1", borderRadius: 2 }} />
            )
          ) : o.type === "carousel" ? (
            o.images?.[0]?.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={o.images[0].url}
                alt={o.images[0].alt ?? ""}
                draggable={false}
                loading="lazy"
                style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 3 }}
              />
            ) : (
              <div style={{ width: "100%", height: "100%", background: "#d6d3d1", borderRadius: 3 }} />
            )
          ) : o.type === "shape" ? (
            o.shape === "line" ? (
              <div style={{ height: 1, marginTop: "50%", background: o.stroke ?? "#a8a29e" }} />
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  background: o.fill && o.fill !== "none" ? o.fill : "transparent",
                  borderRadius: o.shape === "ellipse" ? "50%" : (o.radius ?? 0),
                }}
              />
            )
          ) : o.type === "path" ? null : (
            <div
              style={{
                display: "flex",
                width: "100%",
                height: "100%",
                alignItems: "center",
                justifyContent: "center",
                border: "1px dashed #a8a29e",
                borderRadius: 3,
                background: "#ffffffcc",
                color: "#57534e",
                fontSize: 7,
              }}
            >
              Reservas
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function WebsiteEditor({
  hotelId,
  siteSlug,
  initialDraft,
  sitePublished: initialSitePublished,
  hasChanges: initialHasChanges,
  aiEnabled = false,
  aiMode = "mock",
}: {
  hotelId: string;
  /** Slug público del hotel para abrir el sitio real (`/h/{slug}`). */
  siteSlug: string;
  initialDraft: WebsiteContent;
  sitePublished: boolean;
  hasChanges: boolean;
  /** Muestra la pestaña del asistente (AI_ENABLED). */
  aiEnabled?: boolean;
  /** `openai` si hay proveedor real configurado; `mock` usa solo el motor local. */
  aiMode?: "mock" | "openai";
}) {
  const [draft, setDraft] = useState<WebsiteContent>(initialDraft);
  const [sitePublished, setSitePublishedState] = useState(initialSitePublished);
  const [hasChanges, setHasChanges] = useState(initialHasChanges);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  /** Referencia elegida a mano para alinear; si no sigue en la selección se usa el último seleccionado. */
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [activePage, setActivePage] = useState(0);
  /** Vista general de páginas («Páginas») o edición de una página («Editar»). Solo en sitios multi. */
  const [editorMode, setEditorMode] = useState<"pages" | "edit">("edit");
  const [showHelp, setShowHelp] = useState(false);

  // Ayuda de primer uso: se muestra una vez y se puede silenciar.
  useEffect(() => {
    let mustShow = true;
    try {
      mustShow = window.localStorage.getItem("tuhotel.editor.help.v1") !== "off";
    } catch {
      mustShow = true;
    }
    if (!mustShow) return;
    // En un frame aparte: el servidor no conoce el almacenamiento del navegador.
    const raf = window.requestAnimationFrame(() => setShowHelp(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  function dismissHelp(forever: boolean) {
    setShowHelp(false);
    if (!forever) return;
    try {
      window.localStorage.setItem("tuhotel.editor.help.v1", "off");
    } catch {
      // sin almacenamiento: la ayuda vuelve en la próxima visita
    }
  }

  const isMulti = draft.siteType === "multi";
  const boardMode = isMulti && editorMode === "pages";
  const pages = contentPages(draft);
  const activeCanvas = pages[Math.min(activePage, pages.length - 1)].canvas;

  const selected = selectedIds.length === 1 ? activeCanvas.objects.find((o) => o.id === selectedIds[0]) ?? null : null;
  const multiSelected = selectedIds.length > 1;

  /**
   * Historial de deshacer/rehacer sobre el borrador completo.
   * Vive en un ref (no dispara renders) y un contador fuerza el redibujado de
   * los botones. Los cambios seguidos —por ejemplo, arrastrar un objeto— se
   * agrupan en un solo paso: se fusionan si pasó menos de COALESCE_MS del
   * cambio anterior.
   */
  const history = useRef<{
    past: WebsiteContent[];
    future: WebsiteContent[];
    lastAt: number;
    lastKey: string | null;
  }>({
    past: [],
    future: [],
    lastAt: 0,
    lastKey: null,
  });
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  /**
   * Canal con la pestaña de vista previa. El preview no guarda ni publica:
   * recibe el borrador actual y lo vuelve a pedir cuando se abre o recarga.
   */
  const previewChannel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    const channel = new BroadcastChannel(previewChannelName(hotelId));
    previewChannel.current = channel;
    const onMessage = (event: MessageEvent<PreviewMessage>) => {
      if (event.data?.type === "ready") {
        channel.postMessage({
          type: "content",
          content: draftRef.current,
        } satisfies PreviewMessage);
      }
    };

    channel.addEventListener("message", onMessage);
    return () => {
      channel.removeEventListener("message", onMessage);
      channel.close();
      previewChannel.current = null;
    };
  }, [hotelId]);

  useEffect(() => {
    previewChannel.current?.postMessage({
      type: "content",
      content: draft,
    } satisfies PreviewMessage);
  }, [draft]);

  /** Portapapeles interno del editor (no usa el del sistema). */
  const clipboard = useRef<CanvasObject[]>([]);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });

  function syncHistory() {
    const h = history.current;
    setHistoryState({ canUndo: h.past.length > 0, canRedo: h.future.length > 0 });
  }

  function applyDraft(next: WebsiteContent, coalesce = true) {
    const h = history.current;
    const now = nowMs();
    const key = coalesce ? continuousKey(draftRef.current, next) : null;
    const merge = key !== null && key === h.lastKey && now - h.lastAt < COALESCE_MS;
    if (!merge) {
      h.past.push(draftRef.current);
      if (h.past.length > HISTORY_LIMIT) h.past.shift();
    }
    h.future = [];
    h.lastAt = now;
    h.lastKey = key;
    draftRef.current = next;
    setDraft(next);
    setHasChanges(true);
    syncHistory();
  }

  const undo = useCallback(() => {
    const h = history.current;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(draftRef.current);
    h.lastAt = 0;
    h.lastKey = null;
    draftRef.current = prev;
    setDraft(prev);
    setHasChanges(true);
    setHistoryState({ canUndo: h.past.length > 0, canRedo: h.future.length > 0 });
    setSelectedIds((ids) => {
      const keep = ids.filter((id) => prev.canvas.objects.some((o) => o.id === id));
      return keep.length === ids.length ? ids : keep;
    });
  }, []);

  const redo = useCallback(() => {
    const h = history.current;
    const next = h.future.pop();
    if (!next) return;
    h.past.push(draftRef.current);
    h.lastAt = 0;
    h.lastKey = null;
    draftRef.current = next;
    setDraft(next);
    setHasChanges(true);
    setHistoryState({ canUndo: h.past.length > 0, canRedo: h.future.length > 0 });
    setSelectedIds((ids) => {
      const keep = ids.filter((id) => next.canvas.objects.some((o) => o.id === id));
      return keep.length === ids.length ? ids : keep;
    });
  }, []);

  function addCopies(copies: CanvasObject[]) {
    const d = draftRef.current;
    applyDraft(commitActive({ objects: [...d.canvas.objects, ...copies] }), false);
    setSelectedIds(copies.map((c) => c.id));
  }

  function duplicateSelected() {
    const objs = draftRef.current.canvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
    if (objs.length === 0) return;
    addCopies(cloneObjects(objs, 20, 20));
  }

  function copySelected() {
    const objs = draftRef.current.canvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
    if (objs.length === 0) return;
    clipboard.current = objs.map((o) => JSON.parse(JSON.stringify(o)) as CanvasObject);
    setMessage(objs.length === 1 ? "Objeto copiado." : `${objs.length} objetos copiados.`);
  }

  /** Cortar: copia al portapapeles interno y borra (el pegado funciona en otra página). */
  function cutSelected() {
    const objs = draftRef.current.canvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
    if (objs.length === 0) return;
    clipboard.current = objs.map((o) => JSON.parse(JSON.stringify(o)) as CanvasObject);
    const ids = new Set(objs.map((o) => o.id));
    setObjects(draftRef.current.canvas.objects.filter((o) => !ids.has(o.id)));
    setSelectedIds([]);
    setMessage(objs.length === 1 ? "Objeto cortado." : `${objs.length} objetos cortados.`);
  }

  function pasteClipboard() {
    if (clipboard.current.length === 0) return;
    addCopies(cloneObjects(clipboard.current, 20, 20));
    // cada pegado se corre un poco más, para que no queden apilados
    clipboard.current = clipboard.current.map((o) => ({ ...o, x: o.x + 20, y: o.y + 20 }));
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      // dentro de un campo de texto manda el deshacer nativo
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t?.isContentEditable) return;
      // Esc sin nada seleccionado en «Editar» vuelve a la vista general de páginas.
      if (
        e.key === "Escape" &&
        isMulti &&
        editorMode === "edit" &&
        viewMode === "desktop" &&
        selectedIds.length === 0 &&
        !templatesOpen
      ) {
        setEditorMode("pages");
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        redo();
      } else if (key === "d") {
        e.preventDefault();
        duplicateSelected();
      } else if (key === "c") {
        e.preventDefault();
        copySelected();
      } else if (key === "x") {
        e.preventDefault();
        cutSelected();
      } else if (key === "v") {
        e.preventDefault();
        pasteClipboard();
      } else if (key === "g") {
        e.preventDefault();
        if (e.shiftKey) ungroupSelected();
        else groupSelected();
      } else if (e.shiftKey && /^[1-8]$/.test(e.key)) {
        // 1..6 alinean (entre objetos si hay 2+, al lienzo si hay uno), 7..8 distribuyen
        e.preventDefault();
        const orden: AlignKind[] = ["left", "hcenter", "right", "top", "vcenter", "bottom"];
        const n = Number(e.key);
        if (selectedIds.length >= 2) {
          if (n <= 6) alignBetween(orden[n - 1]);
          else distribute(n === 7 ? "x" : "y");
        } else if (selectedIds.length === 1 && n <= 6) {
          alignTo(orden[n - 1]);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function setTheme(patch: Partial<WebsiteContent["theme"]>) {
    applyDraft({ ...draftRef.current, theme: { ...draftRef.current.theme, ...patch } });
  }

  /** Escribe sobre la página activa y mantiene `canvas` y `pages` sincronizados. */
  function commitActive(patch: Partial<Canvas>): WebsiteContent {
    const d = draftRef.current;
    if (d.siteType !== "multi" || !d.pages?.length) {
      return { ...d, canvas: { ...d.canvas, ...patch } };
    }
    const canvas = { ...(d.pages[activePage]?.canvas ?? d.canvas), ...patch };
    const pages = d.pages.map((p, i) => (i === activePage ? { ...p, canvas } : p));
    return { ...d, canvas, pages };
  }

  function setCanvas(patch: Partial<Canvas>) {
    applyDraft(commitActive(patch));
  }

  function setObjects(objects: CanvasObject[]) {
    setCanvas({ objects });
  }

  function updateObject(id: string, patch: Partial<CanvasObject>) {
    setObjects(activeCanvas.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }

  /** Enlace efectivo del objeto para el panel (botones: acción heredada). */
  function selectedLinkValue(o: CanvasObject): SiteLink | undefined {
    if (o.link) return o.link;
    if (o.type === "button") return { action: o.action ?? "reserve", target: o.target };
    return undefined;
  }

  /** Guarda el enlace: los botones siguen usando su acción propia (compatible). */
  function setObjectLink(id: string, link: SiteLink | undefined) {
    const obj = activeCanvas.objects.find((o) => o.id === id);
    if (!obj) return;
    if (obj.type === "button") {
      updateObject(id, {
        link: undefined,
        action: link?.action ?? "reserve",
        target: link?.target,
      });
      return;
    }
    updateObject(id, { link });
  }

  function updateCarouselImage(id: string, index: number, patch: Partial<CarouselImage>) {
    const obj = activeCanvas.objects.find((o) => o.id === id);
    const images = [...(obj?.images ?? [])];
    if (!images[index]) return;
    images[index] = { ...images[index], ...patch };
    updateObject(id, { images });
  }

  function addCarouselImage(id: string) {
    const obj = activeCanvas.objects.find((o) => o.id === id);
    const images = [...(obj?.images ?? [])];
    if (images.length >= 12) {
      setMessage("Máximo 12 fotos por carrusel.");
      return;
    }
    images.push({
      url: `https://picsum.photos/seed/carrusel-${newObjectId()}/1200/800`,
      alt: `Foto ${images.length + 1}`,
    });
    updateObject(id, { images });
  }

  function removeCarouselImage(id: string, index: number) {
    const obj = activeCanvas.objects.find((o) => o.id === id);
    const images = [...(obj?.images ?? [])];
    if (images.length <= 1) return;
    images.splice(index, 1);
    updateObject(id, { images });
  }

  function removeSelected() {
    if (selectedIds.length === 0) return;
    const borrables = activeCanvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
    if (borrables.length === 0) return;
    setObjects(activeCanvas.objects.filter((o) => !borrables.some((b) => b.id === o.id)));
    setSelectedIds((ids) => ids.filter((id) => !borrables.some((b) => b.id === id)));
  }

  /** Bloquea o desbloquea objetos: no se agarran, ni se mueven, ni se borran desde el lienzo. */
  function toggleLock(ids: string[], locked: boolean) {
    const d = draftRef.current;
    applyDraft(
      commitActive({
        objects: d.canvas.objects.map((o) => (ids.includes(o.id) ? { ...o, locked } : o)),
      }),
      false,
    );
  }

  /** Agrupa la selección: al tocar uno se seleccionan y mueven todos. */
  function groupSelected() {
    if (selectedIds.length < 2) return;
    const gid = newObjectId();
    const d = draftRef.current;
    applyDraft(
      commitActive({
        objects: d.canvas.objects.map((o) =>
          selectedIds.includes(o.id) ? { ...o, groupId: gid } : o,
        ),
      }),
      false,
    );
  }

  /** Desagrupa los objetos seleccionados que estén en un grupo. */
  function ungroupSelected() {
    const d = draftRef.current;
    const conGrupo = d.canvas.objects.filter((o) => selectedIds.includes(o.id) && o.groupId);
    if (conGrupo.length === 0) return;
    applyDraft(
      commitActive({
        objects: d.canvas.objects.map((o) =>
          conGrupo.some((g) => g.id === o.id) ? { ...o, groupId: undefined } : o,
        ),
      }),
      false,
    );
  }

  function moveLayer(delta: number) {
    if (selectedIds.length !== 1) return;
    const i = activeCanvas.objects.findIndex((o) => o.id === selectedIds[0]);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= activeCanvas.objects.length) return;
    const next = [...activeCanvas.objects];
    [next[i], next[j]] = [next[j], next[i]];
    setObjects(next);
  }

  function alignTo(kind: AlignKind) {
    const objs = activeCanvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
    if (objs.length === 0) return;
    const cw = activeCanvas.width;
    const ch = activeCanvas.height;
    // con varios objetos se alinea la caja que los contiene
    const left = Math.min(...objs.map((o) => o.x));
    const right = Math.max(...objs.map((o) => o.x + o.w));
    const top = Math.min(...objs.map((o) => o.y));
    const bottom = Math.max(...objs.map((o) => o.y + o.h));
    let dx = 0;
    let dy = 0;
    if (kind === "left") dx = -left;
    if (kind === "hcenter") dx = Math.round((cw - (right - left)) / 2) - left;
    if (kind === "right") dx = cw - (right - left) - left;
    if (kind === "top") dy = -top;
    if (kind === "vcenter") dy = Math.round((ch - (bottom - top)) / 2) - top;
    if (kind === "bottom") dy = ch - (bottom - top) - top;
    if (dx === 0 && dy === 0) return;
    setObjects(
      activeCanvas.objects.map((o) =>
        selectedIds.includes(o.id) && !o.locked ? { ...o, x: o.x + dx, y: o.y + dy } : o,
      ),
    );
  }

  function selectedMovables(): CanvasObject[] {
    return activeCanvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
  }

  /** Objeto de referencia: el elegido a mano, o el último seleccionado. */
  function keyObject(): CanvasObject | null {
    const objs = selectedMovables();
    if (objs.length === 0) return null;
    const ultimo = selectedIds[selectedIds.length - 1];
    return (
      objs.find((o) => o.id === referenceId) ??
      objs.find((o) => o.id === ultimo) ??
      objs[objs.length - 1]
    );
  }

  /** Alinea los demás objetos con la referencia (cada uno se mueve por su cuenta). */
  function alignBetween(kind: AlignKind) {
    const key = keyObject();
    if (!key) return;
    const movibles = activeCanvas.objects.filter(
      (o) => selectedIds.includes(o.id) && !o.locked && o.id !== key.id,
    );
    if (movibles.length === 0) return;
    setObjects(
      activeCanvas.objects.map((o) => {
        if (!movibles.some((m) => m.id === o.id)) return o;
        let x = o.x;
        let y = o.y;
        if (kind === "left") x = key.x;
        if (kind === "hcenter") x = key.x + (key.w - o.w) / 2;
        if (kind === "right") x = key.x + key.w - o.w;
        if (kind === "top") y = key.y;
        if (kind === "vcenter") y = key.y + (key.h - o.h) / 2;
        if (kind === "bottom") y = key.y + key.h - o.h;
        return { ...o, x: Math.round(x), y: Math.round(y) };
      }),
    );
  }

  /** Reparte los objetos dejando los extremos quietos y los centros equidistantes. */
  function distribute(axis: "x" | "y") {
    const objs = activeCanvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
    if (objs.length < 3) return;
    const centro = (o: CanvasObject) => (axis === "x" ? o.x + o.w / 2 : o.y + o.h / 2);
    const orden = [...objs].sort((a, b) => centro(a) - centro(b));
    const inicio = centro(orden[0]);
    const fin = centro(orden[orden.length - 1]);
    const paso = (fin - inicio) / (orden.length - 1);
    const desplazamientos = new Map<string, number>();
    orden.forEach((o, i) => {
      if (i === 0 || i === orden.length - 1) return;
      desplazamientos.set(o.id, Math.round(inicio + paso * i - centro(o)));
    });
    if (desplazamientos.size === 0) return;
    setObjects(
      activeCanvas.objects.map((o) => {
        const d = desplazamientos.get(o.id);
        if (!d) return o;
        return axis === "x" ? { ...o, x: o.x + d } : { ...o, y: o.y + d };
      }),
    );
  }

  /** Alineación entre objetos (referencia: el último seleccionado) y distribución. */
  function alignBetweenSection() {
    const key = keyObject();
    if (!key || selectedIds.length < 2) return null;
    const titulos: Record<AlignKind, string> = {
      left: "Alinear a la izquierda de la referencia",
      hcenter: "Centrar horizontalmente con la referencia",
      right: "Alinear a la derecha de la referencia",
      top: "Alinear arriba de la referencia",
      vcenter: "Centrar verticalmente con la referencia",
      bottom: "Alinear abajo de la referencia",
    };
    return (
      <section>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase text-stone-500">
          Alinear entre objetos
        </h3>
        <label className="mb-1.5 flex items-center gap-1 text-[11px] text-stone-500">
          Referencia:
          <select
            value={key.id}
            onChange={(e) => setReferenceId(e.target.value)}
            className={`${inputClass} w-auto flex-1 py-0.5 text-[11px]`}
            title="Objeto contra el que se alinea; por defecto el último seleccionado"
          >
            {selectedMovables().map((o) => (
              <option key={o.id} value={o.id}>
                {layerLabel(o)}
              </option>
            ))}
          </select>
        </label>
        <p className="mb-1.5 text-[10px] text-stone-400">
          Atajos: Ctrl+Shift+1…6 alinea · 7/8 distribuyen
        </p>
        <div className="flex items-center gap-1">
          {(["left", "hcenter", "right"] as AlignKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => alignBetween(k)}
              title={titulos[k]}
              className="rounded border border-stone-300 p-1 hover:bg-stone-100"
            >
              <AlignIcon kind={k} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex items-center gap-1">
          {(["top", "vcenter", "bottom"] as AlignKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => alignBetween(k)}
              title={titulos[k]}
              className="rounded border border-stone-300 p-1 hover:bg-stone-100"
            >
              <AlignIcon kind={k} />
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => distribute("x")}
            disabled={selectedIds.length < 3}
            title="Distribuir horizontalmente (centros equidistantes)"
            className="flex-1 rounded border border-stone-300 px-1 py-0.5 text-[11px] hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ⇔ Distribuir
          </button>
          <button
            type="button"
            onClick={() => distribute("y")}
            disabled={selectedIds.length < 3}
            title="Distribuir verticalmente (centros equidistantes)"
            className="flex-1 rounded border border-stone-300 px-1 py-0.5 text-[11px] hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ⇕ Distribuir
          </button>
        </div>
      </section>
    );
  }

  /** Botones de alineación (sirven para un objeto o para el grupo seleccionado). */
  function alignSection() {
    return (
      <Section title="Alinear al lienzo" defaultOpen={false}>
        <div className="flex items-center gap-1">
          {(["left", "hcenter", "right"] as AlignKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => alignTo(k)}
              title={k === "left" ? "Alinear a la izquierda" : k === "hcenter" ? "Centrar horizontal" : "Alinear a la derecha"}
              className="rounded border border-stone-300 p-1 hover:bg-stone-100"
            >
              <AlignIcon kind={k} />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {(["top", "vcenter", "bottom"] as AlignKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => alignTo(k)}
              title={k === "top" ? "Alinear arriba" : k === "vcenter" ? "Centrar vertical" : "Alinear abajo"}
              className="rounded border border-stone-300 p-1 hover:bg-stone-100"
            >
              <AlignIcon kind={k} />
            </button>
          ))}
        </div>
      </Section>
    );
  }

  function applyTemplate(tpl: SiteTemplate) {
    const d = draftRef.current;
    const canvas: Canvas = {
      width: tpl.canvas.width,
      height: tpl.canvas.height,
      background: tpl.canvas.background,
      objects: tpl.canvas.objects.map((o) => ({ ...o })),
    };
    const multi = d.siteType === "multi" && d.pages?.length;
    applyDraft(
      multi
        ? {
            ...d,
            theme: { ...tpl.theme },
            canvas,
            pages: d.pages!.map((p, i) => (i === activePage ? { ...p, canvas } : p)),
          }
        : {
            theme: { ...tpl.theme },
            canvas,
          },
      false,
    );
    setSelectedIds([]);
    setTemplatesOpen(false);
    setMessage(`Plantilla "${tpl.name}" aplicada. Guardá el borrador para conservarla.`);
  }

  /** Cambia el tipo de sitio: una página o varias páginas. */
  function setSiteType(type: SiteType) {
    const d = draftRef.current;
    if (type === "multi") {
      if (d.siteType === "multi" && d.pages?.length) return;
      const page: WebsitePage = { slug: "inicio", title: "Inicio", canvas: d.canvas };
      applyDraft({ ...d, siteType: "multi", pages: [page] }, false);
    } else {
      // colapsar a una sola página conservando la activa
      applyDraft({ ...d, siteType: "single", canvas: activeCanvas, pages: undefined }, false);
      setEditorMode("edit");
    }
    setActivePage(0);
    setSelectedIds([]);
  }

  function addPage() {
    const d = draftRef.current;
    const list = d.pages ?? [];
    if (list.length >= 20) {
      setMessage("Máximo 20 páginas.");
      return;
    }
    const title = `Página ${list.length + 1}`;
    const slug = uniquePageSlug(d, title, list.length);
    const page: WebsitePage = {
      slug,
      title,
      canvas: { ...DEFAULT_CANVAS, background: d.canvas.background },
    };
    const pages = [...list, page];
    const nav = d.nav ? [...d.nav, { pageSlug: slug }] : d.nav;
    applyDraft({ ...d, siteType: "multi", canvas: page.canvas, pages, nav }, false);
    setActivePage(pages.length - 1);
    setSelectedIds([]);
  }

  /** Duplica una página con objetos nuevos y un slug único, justo después. */
  function duplicatePage(index: number) {
    const d = draftRef.current;
    const list = d.pages ?? [];
    const source = list[index];
    if (!source || list.length >= 20) return;
    const title = `${source.title} copia`;
    const slug = uniquePageSlug(d, title, list.length);
    const canvas: Canvas = {
      ...source.canvas,
      objects: cloneObjects(source.canvas.objects, 0, 0),
    };
    const pages = [...list];
    pages.splice(index + 1, 0, { slug, title, canvas });
    let nav = d.nav;
    if (d.nav) {
      const next = [...d.nav];
      const at = next.findIndex((item) => item.pageSlug === source.slug);
      const row = { pageSlug: slug, label: `${source.title} copia` };
      if (at >= 0) next.splice(at + 1, 0, row);
      else next.push(row);
      nav = next;
    }
    applyDraft({ ...d, canvas: canvas, pages, nav }, false);
    setActivePage(index + 1);
    setSelectedIds([]);
  }

  /** Mueve una página (arrastre) sin perder el borrador ni la página activa. */
  function movePage(from: number, to: number) {
    const d = draftRef.current;
    const list = d.pages ?? [];
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return;
    const activeSlug = list[activePage]?.slug;
    const pages = [...list];
    const [page] = pages.splice(from, 1);
    pages.splice(to, 0, page);
    const nextActive = pages.findIndex((item) => item.slug === activeSlug);
    applyDraft({ ...d, pages }, false);
    setActivePage(nextActive >= 0 ? nextActive : Math.min(activePage, pages.length - 1));
    setSelectedIds([]);
  }

  function removePage(index: number) {
    const d = draftRef.current;
    const list = d.pages ?? [];
    if (list.length <= 1) return;
    const removed = list[index];
    const pages = list.filter((_, i) => i !== index);
    const nextActive = Math.min(index, pages.length - 1);
    const nav = removed
      ? d.nav?.filter((item) => item.pageSlug !== removed.slug)
      : d.nav;
    applyDraft({ ...d, canvas: pages[nextActive].canvas, pages, nav }, false);
    setActivePage(nextActive);
    setSelectedIds([]);
  }

  function renamePage(index: number, title: string) {
    const d = draftRef.current;
    if (!d.pages) return;
    const pages = d.pages.map((p, i) => (i === index ? { ...p, title } : p));
    applyDraft({ ...d, pages }, false);
  }

  /** Cambia el orden y los nombres visibles del menú de navegación. */
  function setNav(nav: WebsiteNavItem[]) {
    const d = draftRef.current;
    applyDraft({ ...d, nav }, false);
  }

  function switchPage(index: number) {
    if (index === activePage) return;
    // Actualiza `canvas` (espejo de la página activa) sin tocar el historial:
    // la navegación entre páginas no es una edición de contenido.
    const d = draftRef.current;
    const target = d.pages?.[index]?.canvas;
    if (target) {
      draftRef.current = { ...d, canvas: target };
      setDraft(draftRef.current);
    }
    setActivePage(index);
    setSelectedIds([]);
  }

  /** Entra a editar una página desde la vista general. */
  function openPage(index: number) {
    switchPage(index);
    setEditorMode("edit");
  }

  /** Guarda la posición de un marco en la vista general (un paso de deshacer). */
  function movePageFrame(slug: string, position: PageBoardPosition) {
    const d = draftRef.current;
    if (!d.pages) return;
    applyDraft({ ...d, pages: movePageOnBoard(d.pages, slug, position) }, false);
  }

  async function handleSave() {
    setSaving(true);
    setMessage("");
    const result = await saveDraft(hotelId, draft);
    setSaving(false);
    setMessage(result.ok ? "Borrador guardado." : result.error ?? "Error.");
  }
  async function handlePublish() {
    setSaving(true);
    setMessage("");
    const result = await saveAndPublish(hotelId, draft);
    setSaving(false);
    if (result.ok) {
      setHasChanges(false);
      setMessage(
        sitePublished
          ? "Publicado: lo que ves en el editor ya está en la web."
          : "Guardado y publicado. El sitio está despublicado: activalo para que se vea.",
      );
    } else {
      setMessage(result.error ?? "Error.");
    }
  }

  async function handleToggleSite() {
    setSaving(true);
    setMessage("");
    const result = await setSitePublished(hotelId, !sitePublished);
    setSaving(false);
    if (result.ok) {
      setSitePublishedState(!sitePublished);
      setMessage(!sitePublished ? "Sitio publicado." : "Sitio despublicado.");
    } else {
      setMessage(result.error ?? "Error.");
    }
  }

  function openPreview() {
    const preview = window.open(`/preview/${hotelId}`, `site-preview-${hotelId}`);
    if (!preview) {
      setMessage("El navegador bloqueó la pestaña. Permití ventanas emergentes para este sitio.");
      return;
    }

    preview.focus();
    previewChannel.current?.postMessage({
      type: "content",
      content: draftRef.current,
    } satisfies PreviewMessage);
    setMessage("Vista previa abierta: se actualiza mientras editás.");
  }

  async function uploadFile(file: File): Promise<string | null> {
    setMessage("Subiendo imagen…");
    const fd = new FormData();
    fd.append("hotelId", hotelId);
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const json = (await res.json()) as { url?: string; error?: string };
    if (json.url) {
      setMessage("Imagen subida.");
      return json.url;
    }
    setMessage(json.error ?? "No se pudo subir.");
    return null;
  }

  return (
    <div className="flex h-[calc(100vh-9rem)] min-h-[560px] flex-col overflow-hidden rounded-xl border border-stone-200 bg-white">
      {/* Barra superior */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50 px-3 py-2">
        <span className="text-[11px] font-semibold uppercase text-stone-400">Editor del sitio</span>
        <button
          type="button"
          onClick={() => setTemplatesOpen(true)}
          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-stone-100"
        >
          Plantillas
        </button>
        <button
          type="button"
          onClick={openPreview}
          title="Abrir una pestaña con la vista previa del borrador"
          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-stone-100"
        >
          Vista previa
        </button>
        <div className="flex rounded-lg border border-stone-300 bg-white p-0.5">
          {(
            [
              ["desktop", "Escritorio"],
              ["mobile", "Celular"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setViewMode(value)}
              aria-pressed={viewMode === value}
              title={
                value === "mobile"
                  ? "Ver la pila celular dentro del editor"
                  : "Volver al lienzo de escritorio"
              }
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                viewMode === value
                  ? "bg-brand-800 text-white"
                  : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {sitePublished && siteSlug ? (
          <a
            href={`/h/${siteSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir el sitio publicado en una pestaña nueva (no el borrador)"
            className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-stone-100"
          >
            Ir a la web
          </a>
        ) : (
          <span
            title="El sitio está despublicado: publicalo para verlo en la web"
            className="cursor-not-allowed rounded-lg border border-stone-200 bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-400"
          >
            Ir a la web
          </span>
        )}
        {hasChanges ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
            Sin publicar
          </span>
        ) : (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
            Publicado
          </span>
        )}
        <span className="text-[11px] text-stone-500">
          {sitePublished ? "Sitio visible" : "Sitio oculto"}
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg bg-brand-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? "Guardando…" : "Guardar borrador"}
          </button>
          <button
            type="button"
            onClick={handlePublish}
            disabled={saving || !hasChanges}
            className="rounded-lg bg-accent-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-500 disabled:opacity-50"
          >
            Publicar cambios
          </button>
          <button
            type="button"
            onClick={handleToggleSite}
            disabled={saving}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100"
          >
            {sitePublished ? "Despublicar" : "Publicar sitio"}
          </button>
        </div>
      </div>

      {/* Tipo de sitio y páginas */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2">
        <span className="text-[11px] font-semibold uppercase text-stone-400">Tipo de sitio</span>
        <select
          value={isMulti ? "multi" : "single"}
          onChange={(e) => setSiteType(e.target.value as SiteType)}
          className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs outline-none focus:border-brand-800"
        >
          <option value="single">Una página (scroll)</option>
          <option value="multi">Varias páginas (con menú)</option>
        </select>
        <span className="text-[10px] text-stone-400">
          {isMulti
            ? "La primera página es el inicio. El orden del menú se edita en el panel izquierdo."
            : "Un sitio de una sola página que se recorre hacia abajo."}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {isMulti ? (
            <div className="flex rounded-lg border border-stone-300 bg-white p-0.5" role="group" aria-label="Vista del editor">
              {(
                [
                  ["pages", "Páginas", "Ver todas las páginas juntas (vista general)"],
                  ["edit", "Editar", "Editar la página seleccionada"],
                ] as const
              ).map(([value, label, title]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setEditorMode(value);
                    if (value === "pages") setSelectedIds([]);
                  }}
                  aria-pressed={editorMode === value}
                  title={title}
                  className={`rounded-md px-2.5 py-0.5 text-[11px] font-medium ${
                    editorMode === value ? "bg-brand-800 text-white" : "text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSiteType("multi")}
              title="Pasar a un sitio con varias páginas y menú"
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium hover:bg-stone-100"
            >
              Convertir en varias páginas
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Páginas y capas (izquierda) */}
        <aside className="flex w-52 shrink-0 flex-col border-r border-stone-200 bg-stone-50/60">
          {isMulti && (
            <div className="shrink-0 border-b border-stone-200">
              <PagesPanel
                pages={pages}
                activeIndex={activePage}
                nav={draft.nav}
                onSwitch={switchPage}
                onAdd={addPage}
                onDuplicate={duplicatePage}
                onRename={renamePage}
                onReorder={movePage}
                onRemove={removePage}
                onChangeNav={setNav}
              />
            </div>
          )}
          {!boardMode && (<>
          <p className="border-b border-stone-200 px-3 py-2 text-[11px] font-semibold uppercase text-stone-400">
            Capas
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className={`mb-1 flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs ${
                selectedIds.length === 0 ? "bg-brand-800 text-white" : "text-stone-600 hover:bg-stone-200/70"
              }`}
            >
              <span className="text-[10px]">▢</span>
              <span className="truncate">Lienzo / fondo</span>
            </button>
            {[...activeCanvas.objects].reverse().map((o) => (
              <div key={o.id} className="mb-1 flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) =>
                    setSelectedIds((ids) => {
                      const grupo = o.groupId
                        ? activeCanvas.objects.filter((x) => x.groupId === o.groupId).map((x) => x.id)
                        : [o.id];
                      if (!e.shiftKey) return grupo;
                      const yaEstaba = grupo.every((id) => ids.includes(id));
                      return yaEstaba
                        ? ids.filter((id) => !grupo.includes(id))
                        : [...ids, ...grupo.filter((id) => !ids.includes(id))];
                    })
                  }
                  title="Clic para seleccionar · Shift+clic para sumar a la selección"
                  className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-2 py-1 text-left text-xs ${
                    selectedIds.includes(o.id) ? "bg-brand-800 text-white" : "text-stone-600 hover:bg-stone-200/70"
                  }`}
                >
                  <span className="w-3 shrink-0 text-center text-[10px] opacity-70">{layerIcon(o)}</span>
                  <span className={`truncate ${o.locked ? "italic opacity-60" : ""}`}>{layerLabel(o)}</span>
                  {o.groupId && (
                    <span className="ml-auto shrink-0 text-[10px] opacity-70" title="Agrupado con otros objetos">
                      ⛓
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => toggleLock([o.id], !o.locked)}
                  title={o.locked ? "Desbloquear" : "Bloquear"}
                  aria-label={o.locked ? `Desbloquear ${layerLabel(o)}` : `Bloquear ${layerLabel(o)}`}
                  className={`shrink-0 rounded px-1 py-1 text-[11px] leading-none hover:bg-stone-200/70 ${
                    o.locked ? "opacity-100" : "opacity-40"
                  }`}
                >
                  {o.locked ? "🔒" : "🔓"}
                </button>
              </div>
            ))}
            {activeCanvas.objects.length === 0 && (
              <p className="px-2 py-3 text-[11px] text-stone-400">
                Todavía no hay objetos. Usá las herramientas del lienzo.
              </p>
            )}
          </div>
          </>)}
        </aside>

        {/* Lienzo (centro) */}
        <div className="flex min-w-0 flex-1 flex-col gap-2 bg-stone-200/60 p-4">
          {showHelp && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
              <span>
                Arrastrá para mover, tirá de los puntos para cambiar el tamaño. Seleccioná varios
                objetos arrastrando un recuadro sobre el fondo; Mayús suma o quita.
              </span>
              <button
                type="button"
                onClick={() => dismissHelp(false)}
                className="ml-auto rounded border border-sky-300 px-2 py-0.5 hover:bg-sky-100"
              >
                Entendido
              </button>
              <button
                type="button"
                onClick={() => dismissHelp(true)}
                className="rounded border border-sky-300 px-2 py-0.5 hover:bg-sky-100"
              >
                No mostrar más
              </button>
            </div>
          )}

          {boardMode ? (
            <PagesBoard
              pages={pages}
              activeIndex={activePage}
              sitePath={`/h/${siteSlug}`}
              onSelect={switchPage}
              onOpen={openPage}
              onMovePage={movePageFrame}
            />
          ) : viewMode === "mobile" ? (
            <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto py-2">
              <div className="mb-2 flex items-center gap-2 text-[11px] text-stone-500">
                <span>Vista celular de «{pages[activePage]?.title}»</span>
                <button
                  type="button"
                  onClick={() => setViewMode("desktop")}
                  className="rounded border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-medium hover:bg-stone-100"
                >
                  Volver a editar
                </button>
              </div>
              <div className="w-[390px] max-w-full overflow-hidden rounded-[2rem] border-[10px] border-stone-900 bg-white shadow-2xl">
                <SiteVisual
                  forceMobile
                  width={activeCanvas.width}
                  height={activeCanvas.height}
                  background={activeCanvas.background}
                  objects={activeCanvas.objects}
                  sitePath={`/h/${siteSlug}`}
                  homeSlug={pages[0]?.slug}
                />
              </div>
            </div>
          ) : (
            <CanvasEditor
              width={activeCanvas.width}
              height={activeCanvas.height}
              background={activeCanvas.background}
              objects={activeCanvas.objects}
              selectedIds={selectedIds}
              onSelect={setSelectedIds}
              onChange={setObjects}
              onUpload={uploadFile}
              canUndo={historyState.canUndo}
              canRedo={historyState.canRedo}
              onUndo={undo}
              onRedo={redo}
            />
          )}
        </div>

        {/* Propiedades / asistente (derecha) */}
        {boardMode ? (
          <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-stone-200">
            <p className="border-b border-stone-200 bg-white px-3 py-2 text-[11px] font-semibold uppercase text-stone-500">
              Vista general
            </p>
            <div className="space-y-3 p-3 text-xs text-stone-600">
              <p>
                Página seleccionada:{" "}
                <strong className="text-stone-800">{pages[activePage]?.title}</strong>
                {activePage === 0 && <span className="text-stone-400"> (inicio)</span>}
              </p>
              <button
                type="button"
                onClick={() => openPage(activePage)}
                className="w-full rounded-lg bg-brand-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
              >
                Editar esta página
              </button>
              <p className="text-[11px] text-stone-500">
                Las posiciones de las páginas en esta vista son solo para ordenarte: no cambian el
                sitio publicado ni el orden del menú. Esc en «Editar», sin nada seleccionado,
                vuelve acá.
              </p>
            </div>
            {message && (
              <p className="mt-auto border-t border-stone-200 px-3 py-2 text-[11px] text-stone-600">{message}</p>
            )}
          </aside>
        ) : (
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-stone-200">
          <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-stone-200 bg-white px-2 py-1.5">
            <button
              type="button"
              onClick={() => setAssistantOpen(false)}
              aria-pressed={!assistantOpen}
              className={`flex-1 rounded px-2 py-1 text-[11px] font-semibold uppercase ${
                assistantOpen
                  ? "text-stone-400 hover:bg-stone-50"
                  : "bg-stone-100 text-stone-700"
              }`}
            >
              Propiedades
            </button>
            {aiEnabled && (
              <button
                type="button"
                onClick={() => setAssistantOpen(true)}
                aria-pressed={assistantOpen}
                title="Asistente de contenido y diseño"
                className={`flex-1 rounded px-2 py-1 text-[11px] font-semibold uppercase ${
                  assistantOpen
                    ? "bg-brand-800 text-white"
                    : "text-stone-400 hover:bg-stone-50"
                }`}
              >
                ✨ Asistente IA
              </button>
            )}
          </div>

          {assistantOpen && aiEnabled ? (
            <AssistantPanel
              hotelId={hotelId}
              content={draft}
              selected={selected}
              aiMode={aiMode}
              onApply={(next) => {
                applyDraft(next, false);
                setMessage(
                  "Propuesta del asistente aplicada. Deshacela con Ctrl+Z si no te convence.",
                );
              }}
            />
          ) : null}

          {!assistantOpen &&
            (multiSelected ? (
            <div className="space-y-4 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-700">
                  {selectedIds.length} objetos seleccionados
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-[10px] text-stone-500 underline hover:text-stone-700"
                >
                  Quitar selección
                </button>
              </div>

              {alignSection()}
              {alignBetweenSection()}

              <section>
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase text-stone-500">Selección</h3>
                <button
                  type="button"
                  onClick={duplicateSelected}
                  className="w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  title="Duplicar (Ctrl+D)"
                >
                  Duplicar seleccionados
                </button>
                <button
                  type="button"
                  onClick={() =>
                    toggleLock(
                      selectedIds,
                      !activeCanvas.objects.filter((o) => selectedIds.includes(o.id)).every((o) => o.locked),
                    )
                  }
                  className="mt-2 w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                >
                  {activeCanvas.objects.filter((o) => selectedIds.includes(o.id)).every((o) => o.locked)
                    ? "Desbloquear seleccionados"
                    : "Bloquear seleccionados"}
                </button>
                <button
                  type="button"
                  onClick={groupSelected}
                  className="mt-2 w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  title="Agrupar (Ctrl+G)"
                >
                  Agrupar
                </button>
                {activeCanvas.objects.some((o) => selectedIds.includes(o.id) && o.groupId) && (
                  <button
                    type="button"
                    onClick={ungroupSelected}
                    className="mt-2 w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                    title="Desagrupar (Ctrl+Shift+G)"
                  >
                    Desagrupar
                  </button>
                )}
                <button
                  type="button"
                  onClick={removeSelected}
                  className="mt-2 w-full rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                >
                  Eliminar seleccionados
                </button>
                <p className="mt-2 text-[11px] leading-relaxed text-stone-500">
                  Shift+clic en el lienzo o en Capas suma o quita objetos. Arrastrá cualquiera del grupo
                  para moverlos todos juntos; Supr los borra.
                </p>
              </section>
            </div>
          ) : selected ? (
            <div className="space-y-4 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-700">
                  {selected.type === "text"
                    ? "Texto"
                    : selected.type === "image"
                      ? "Imagen"
                      : selected.type === "carousel"
                        ? "Carrusel"
                        : selected.type === "button"
                          ? "Botón"
                          : selected.type === "shape"
                            ? "Forma"
                            : selected.type === "path"
                              ? "Trazo libre"
                              : "Reservas"}
                </span>
                <span className="text-[10px] text-stone-400">#{selected.id}</span>
              </div>

              <Section title="Posición y tamaño">
                {selected.locked && (
                  <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                    🔒 Bloqueado: no se mueve ni se redimensiona. Desbloquealo para editarlo.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <NumField
                    label="X"
                    value={selected.x}
                    disabled={selected.locked}
                    hint={formatCm(selected.x)}
                    onChange={(v) => updateObject(selected.id, { x: v })}
                  />
                  <NumField
                    label="Y"
                    value={selected.y}
                    disabled={selected.locked}
                    hint={formatCm(selected.y)}
                    onChange={(v) => updateObject(selected.id, { y: v })}
                  />
                  <NumField
                    label="Ancho"
                    value={selected.w}
                    min={24}
                    disabled={selected.locked}
                    hint={formatCm(selected.w)}
                    onChange={(v) => updateObject(selected.id, { w: v })}
                  />
                  <NumField
                    label="Alto"
                    value={selected.h}
                    min={24}
                    disabled={selected.locked}
                    hint={formatCm(selected.h)}
                    onChange={(v) => updateObject(selected.id, { h: v })}
                  />
                </div>
              </Section>

              {alignSection()}

              {selected.type !== "button" && selected.type !== "booking" && (
                <Section title="Enlace" defaultOpen={false}>
                  <LinkEditor
                    link={selected.link}
                    pages={pages}
                    onChange={(link) => setObjectLink(selected.id, link)}
                  />
                </Section>
              )}

              <Section title="Celular" defaultOpen={false}>
                <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
                  <input
                    type="checkbox"
                    checked={selected.mobileHidden === true}
                    disabled={selected.locked}
                    onChange={(e) =>
                      updateObject(selected.id, { mobileHidden: e.target.checked })
                    }
                    className="accent-stone-900"
                  />
                  Ocultar en celular
                </label>
                {selected.type === "shape" &&
                  selected.mobileHidden !== false &&
                  selected.mobileOrder === undefined && (
                    <p className="text-[11px] leading-relaxed text-stone-500">
                      Las formas decorativas se ocultan en celular por defecto;
                      desmarcá esta casilla para mostrarla.
                    </p>
                  )}
                <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                  Orden en celular
                  <input
                    type="number"
                    value={selected.mobileOrder ?? ""}
                    disabled={selected.locked}
                    placeholder="Automático"
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const parsed = raw === "" ? undefined : Number.parseInt(raw, 10);
                      updateObject(selected.id, {
                        mobileOrder:
                          parsed !== undefined && Number.isFinite(parsed)
                            ? parsed
                            : undefined,
                      });
                    }}
                    className={`${inputClass} bg-white`}
                  />
                </label>
              </Section>

              {selected.type === "text" && (
                <Section title="Texto">
                  <textarea
                    value={selected.text ?? ""}
                    onChange={(e) => updateObject(selected.id, { text: e.target.value })}
                    rows={4}
                    className={inputClass}
                  />
                  <label className="mt-2 flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                    Fuente
                    <select
                      value={selected.fontFamily ?? ""}
                      onChange={(e) => updateObject(selected.id, { fontFamily: e.target.value || undefined })}
                      className={`${inputClass} bg-white`}
                    >
                      <option value="">Heredar del tema</option>
                      {SITE_FONTS.map((f) => (
                        <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <NumField
                      label="Tamaño"
                      value={selected.fontSize ?? 24}
                      min={8}
                      onChange={(v) => updateObject(selected.id, { fontSize: v })}
                    />
                    <ColorField
                      label="Color"
                      value={selected.color ?? "#22302c"}
                      onChange={(v) => updateObject(selected.id, { color: v })}
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateObject(selected.id, { bold: !selected.bold })}
                      className={`rounded border px-2 py-1 text-xs font-bold ${
                        selected.bold ? "border-brand-800 bg-brand-800 text-white" : "border-stone-300"
                      }`}
                      title="Negrita"
                    >
                      N
                    </button>
                    {(["left", "center", "right"] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => updateObject(selected.id, { align: a })}
                        className={`rounded border p-1 ${
                          (selected.align ?? "left") === a
                            ? "border-brand-800 bg-brand-800 text-white"
                            : "border-stone-300"
                        }`}
                        title={a === "left" ? "Izquierda" : a === "center" ? "Centro" : "Derecha"}
                      >
                        <AlignIcon kind={a === "left" ? "left" : a === "center" ? "hcenter" : "right"} />
                      </button>
                    ))}
                  </div>
                </Section>
              )}

              {selected.type === "shape" && (
                <Section title="Forma">
                  <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                    Tipo
                    <select
                      value={selected.shape ?? "rect"}
                      onChange={(e) =>
                        updateObject(selected.id, { shape: e.target.value as "rect" | "ellipse" | "line" })
                      }
                      className={`${inputClass} bg-white`}
                    >
                      <option value="rect">Rectángulo</option>
                      <option value="ellipse">Elipse</option>
                      <option value="line">Línea</option>
                    </select>
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <PaintField
                      label="Relleno"
                      value={selected.fill ?? "none"}
                      onChange={(v) => updateObject(selected.id, { fill: v })}
                    />
                    <PaintField
                      label="Borde"
                      value={selected.stroke ?? "#134e48"}
                      onChange={(v) => updateObject(selected.id, { stroke: v })}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <NumField
                      label="Grosor borde"
                      value={selected.strokeWidth ?? 1}
                      min={0}
                      onChange={(v) => updateObject(selected.id, { strokeWidth: v })}
                    />
                    {selected.shape !== "line" && (
                      <NumField
                        label="Radio"
                        value={selected.radius ?? 0}
                        min={0}
                        onChange={(v) => updateObject(selected.id, { radius: v })}
                      />
                    )}
                  </div>
                </Section>
              )}

              {selected.type === "path" && (
                <Section title="Trazo libre">
                  <div className="grid grid-cols-2 gap-2">
                    <PaintField
                      label="Relleno"
                      value={selected.fill ?? "none"}
                      onChange={(v) => updateObject(selected.id, { fill: v })}
                    />
                    <PaintField
                      label="Borde"
                      value={selected.stroke ?? "#134e48"}
                      onChange={(v) => updateObject(selected.id, { stroke: v })}
                    />
                  </div>
                  <div className="mt-2">
                    <NumField
                      label="Grosor borde"
                      value={selected.strokeWidth ?? 2}
                      min={0}
                      onChange={(v) => updateObject(selected.id, { strokeWidth: v })}
                    />
                  </div>
                  <p className="mt-2 text-[11px] leading-snug text-stone-500">
                    Doble clic sobre el trazo en el lienzo para editar sus nodos: arrastrá un punto,
                    clic sobre la línea para agregar y Supr para borrar.
                  </p>
                </Section>
              )}

              {selected.type === "image" && (
                <Section title="Imagen">
                  <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                    Dirección (URL)
                    <input
                      value={selected.url ?? ""}
                      onChange={(e) => updateObject(selected.id, { url: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                  <label className="mt-2 flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                    Texto alternativo
                    <input
                      value={selected.alt ?? ""}
                      onChange={(e) => updateObject(selected.id, { alt: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                </Section>
              )}

              {selected.type === "carousel" && (
                <Section title="Carrusel">
                  <p className="text-[11px] leading-snug text-stone-500">
                    Se muestran de a una. Podés usar JPG, PNG, WebP o GIF animado; máximo 5 MB por
                    archivo.
                  </p>
                  <label className="mb-2 flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                    Estilo del carrusel
                    <select
                      value={selected.carouselStyle ?? "fade"}
                      onChange={(e) =>
                        updateObject(selected.id, {
                          carouselStyle: e.target.value as CarouselStyle,
                        })
                      }
                      className={inputClass}
                    >
                      {CAROUSEL_STYLES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="space-y-2">
                    {(selected.images ?? []).map((image, index) => (
                      <div
                        key={`${selected.id}-foto-${index}`}
                        className="rounded border border-stone-200 bg-stone-50 p-2"
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-stone-600">
                            Foto {index + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeCarouselImage(selected.id, index)}
                            disabled={(selected.images?.length ?? 0) <= 1}
                            className="text-[10px] text-red-700 underline hover:text-red-800 disabled:opacity-40"
                          >
                            Quitar
                          </button>
                        </div>
                        <label className="flex flex-col gap-0.5 text-[10px] font-medium text-stone-500">
                          Dirección (URL)
                          <input
                            value={image.url}
                            onChange={(e) =>
                              updateCarouselImage(selected.id, index, { url: e.target.value })
                            }
                            className={inputClass}
                          />
                        </label>
                        <label className="mt-1 flex flex-col gap-0.5 text-[10px] font-medium text-stone-500">
                          Texto alternativo
                          <input
                            value={image.alt ?? ""}
                            onChange={(e) =>
                              updateCarouselImage(selected.id, index, { alt: e.target.value })
                            }
                            className={inputClass}
                          />
                        </label>
                        <label className="mt-1 block cursor-pointer rounded border border-stone-300 bg-white px-2 py-1 text-center text-[10px] font-medium text-stone-600 hover:bg-stone-100">
                          Subir archivo
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const input = e.currentTarget;
                              const file = input.files?.[0];
                              if (!file) return;
                              const url = await uploadFile(file);
                              if (url) updateCarouselImage(selected.id, index, { url });
                              input.value = "";
                            }}
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => addCarouselImage(selected.id)}
                    className="mt-2 w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  >
                    + Agregar foto
                  </button>
                </Section>
              )}

              {selected.type === "booking" && (
                <p className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-2.5 text-[11px] leading-relaxed text-stone-600">
                  Este bloque muestra el buscador de disponibilidad y el formulario de reserva real del hotel.
                  No se edita acá: cambiá el tamaño o la posición para ubicarlo en la página.
                </p>
              )}

              {selected.type === "button" && (
                <Section title="Botón">
                  <label className="flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                    Texto
                    <input
                      value={selected.label ?? ""}
                      onChange={(e) => updateObject(selected.id, { label: e.target.value })}
                      className={inputClass}
                      placeholder="Reservar"
                    />
                  </label>
                  <div className="mt-2">
                    <p className="mb-1 text-[11px] font-medium text-stone-500">Enlace del botón</p>
                    <LinkEditor
                      link={selectedLinkValue(selected)}
                      isButton
                      pages={pages}
                      onChange={(link) => setObjectLink(selected.id, link)}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <ColorField
                      label="Fondo"
                      value={selected.fill ?? "#134e48"}
                      onChange={(v) => updateObject(selected.id, { fill: v })}
                    />
                    <ColorField
                      label="Texto"
                      value={selected.color ?? "#ffffff"}
                      onChange={(v) => updateObject(selected.id, { color: v })}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <NumField
                      label="Tamaño"
                      value={selected.fontSize ?? 18}
                      min={8}
                      onChange={(v) => updateObject(selected.id, { fontSize: v })}
                    />
                    <NumField
                      label="Radio"
                      value={selected.radius ?? 10}
                      min={0}
                      onChange={(v) => updateObject(selected.id, { radius: v })}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => updateObject(selected.id, { bold: !selected.bold })}
                    className={`mt-2 rounded border px-2 py-1 text-xs font-bold ${
                      selected.bold ? "border-brand-800 bg-brand-800 text-white" : "border-stone-300"
                    }`}
                  >
                    Negrita
                  </button>
                </Section>
              )}

              <Section title="Capa" defaultOpen={false}>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveLayer(1)}
                    className="flex-1 rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  >
                    ▲ Subir
                  </button>
                  <button
                    type="button"
                    onClick={() => moveLayer(-1)}
                    className="flex-1 rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  >
                    ▼ Bajar
                  </button>
                </div>
                <button
                  type="button"
                  onClick={duplicateSelected}
                  className="mt-2 w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  title="Duplicar (Ctrl+D)"
                >
                  Duplicar
                </button>
                <button
                  type="button"
                  onClick={() => toggleLock([selected.id], !selected.locked)}
                  className="mt-2 w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                >
                  {selected.locked ? "Desbloquear" : "Bloquear"}
                </button>
                {selected.groupId && (
                  <button
                    type="button"
                    onClick={ungroupSelected}
                    className="mt-2 w-full rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                    title="Desagrupar (Ctrl+Shift+G)"
                  >
                    Desagrupar
                  </button>
                )}
                <button
                  type="button"
                  onClick={removeSelected}
                  className="mt-2 w-full rounded border border-red-300 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  Eliminar objeto
                </button>
              </Section>
            </div>
          ) : (
            <div className="space-y-4 p-3">
              <section>
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase text-stone-500">Lienzo</h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumField
                    label="Ancho"
                    value={activeCanvas.width}
                    min={400}
                    hint={formatCm(activeCanvas.width)}
                    onChange={(v) => setCanvas({ width: v || 1000 })}
                  />
                  <NumField
                    label="Alto"
                    value={activeCanvas.height}
                    min={400}
                    hint={formatCm(activeCanvas.height)}
                    onChange={(v) => setCanvas({ height: v || 1600 })}
                  />
                </div>
                <div className="mt-2">
                  <ColorField
                    label="Fondo del lienzo"
                    value={activeCanvas.background}
                    onChange={(v) => setCanvas({ background: v })}
                  />
                </div>
              </section>

              <section className="border-t border-stone-200 pt-3">
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase text-stone-500">Tema</h3>
                <div className="grid grid-cols-3 gap-2">
                  <ColorField label="Principal" value={draft.theme.primary} onChange={(v) => setTheme({ primary: v })} />
                  <ColorField label="Acento" value={draft.theme.accent} onChange={(v) => setTheme({ accent: v })} />
                  <ColorField label="Texto" value={draft.theme.text} onChange={(v) => setTheme({ text: v })} />
                </div>
                <label className="mt-2 flex flex-col gap-0.5 text-[11px] font-medium text-stone-500">
                  Tipografía
                  <select
                    value={draft.theme.font}
                    onChange={(e) => setTheme({ font: e.target.value })}
                    className={`${inputClass} bg-white`}
                  >
                    <option value="sans">Sin serif (moderna)</option>
                    <option value="serif">Con serif (clásica)</option>
                  </select>
                </label>

                <div className="mt-3">
                  <p className="text-[11px] font-medium text-stone-500">
                    Combinaciones sugeridas
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {SITE_FONT_COMBOS.map((combo) => (
                      <button
                        key={combo.label}
                        type="button"
                        title="Aplica la serif a los títulos (texto grande) y la sans al resto de esta página"
                        onClick={() => {
                          setObjects(
                            activeCanvas.objects.map((o) =>
                              o.type === "text" && !o.locked
                                ? {
                                    ...o,
                                    fontFamily:
                                      (o.fontSize ?? 24) >= TITLE_FONT_MIN_SIZE
                                        ? combo.title
                                        : combo.body,
                                  }
                                : o,
                            ),
                          );
                          setTheme({ font: "serif" });
                        }}
                        className="rounded-lg border border-stone-300 px-2 py-1 text-[11px] font-medium hover:bg-stone-100"
                        style={{ fontFamily: combo.title }}
                      >
                        {combo.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
                    Aplica título + texto de una vez en esta página.
                  </p>
                </div>
              </section>

              <section className="border-t border-stone-200 pt-3">
                <button
                  type="button"
                  onClick={() => setTemplatesOpen(true)}
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-medium hover:bg-stone-100"
                >
                  Elegir una plantilla
                </button>
              </section>
            </div>
          ))}

          {message && (
            <p className="mt-auto border-t border-stone-200 px-3 py-2 text-[11px] text-stone-600">{message}</p>
          )}
        </aside>
        )}
      </div>

      {/* Modal de plantillas */}
      {templatesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-4"
          onClick={() => setTemplatesOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="text-base font-semibold text-stone-800">Plantillas</h2>
                <p className="text-xs text-stone-500">
                  Elegí un diseño ya armado y después personalizalo. Reemplaza el lienzo actual del borrador.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplatesOpen(false)}
                className="rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
              >
                Cerrar
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SITE_TEMPLATES.map((tpl) => (
                <div key={tpl.id} className="flex flex-col rounded-xl border border-stone-200 p-3">
                  <div className="flex h-44 items-center justify-center overflow-hidden rounded-lg bg-stone-100 p-2">
                    <TemplatePreview tpl={tpl} />
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-stone-800">{tpl.name}</h3>
                  <p className="mt-0.5 flex-1 text-[11px] leading-relaxed text-stone-500">{tpl.description}</p>
                  <button
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="mt-2 rounded-lg bg-brand-800 px-2 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
                  >
                    Usar esta plantilla
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
