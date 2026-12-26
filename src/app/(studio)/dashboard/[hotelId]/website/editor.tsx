"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { SITE_TEMPLATES, type SiteTemplate } from "@/lib/site-templates";
import { BrandLogo } from "@/components/brand-logo";
import { SiteVisual } from "@/components/site-visual";
import { autosaveLabel, createAutosave, type Autosave, type AutosaveStatus } from "@/lib/autosave";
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
  rotationOf,
  siteHeaderEnabled,
  type Canvas,
  type CanvasObject,
  type CarouselImage,
  type CarouselStyle,
  type PageBoardPosition,
  type SiteLink,
  type SiteType,
  type Theme,
  type WebsiteContent,
  type WebsiteNavItem,
  type WebsitePage,
} from "@/lib/website-model";
import { previewChannelName, type PreviewMessage } from "@/lib/site-preview";
import { parseVideoUrl, videoCanonicalUrl, videoRefOf } from "@/lib/video-embed";

import { saveAndPublish, saveDraft, setSitePublished, approveWebsitePublication, rejectWebsitePublication } from "./actions";
import { ConfirmButton } from "@/components/ui/confirm-submit";
import { createSavedTemplate, deleteSavedTemplate } from "./template-actions";
import { AssistantPanel } from "./assistant-panel";
import { CanvasEditor, type CanvasController } from "./canvas-editor";
import { LinkEditor } from "./link-editor";
import { PagesBoard } from "./pages-board";
import { PagesPanel } from "./pages-panel";
import { movePageOnBoard } from "@/lib/website-board";
import {
  brokenLinks,
  incomingLinks,
  outgoingLinkCounts,
  pageLinks,
  retargetPageLinks,
  setPageLink,
  unreachablePages,
} from "@/lib/website-links";
import { buildStartContent, isBlankSite } from "@/lib/site-onboarding";
import {
  preserveGuestScreens,
  withGuestStyle,
  type GuestEditorScreen,
} from "@/lib/guest-screens";
import { GuestScreensRail } from "./guest-screens-rail";
import { SiteIcon, type SiteIconName } from "./site-icons";
import { PosiGrid } from "./properties-posi-grid";
import { bringToFront, dissolveSingletonGroups, groupObjects, objectDisplayName, sendToBack, withObjectName, withObjectsHidden } from "@/lib/canvas-layers";
import { distributeSelection } from "@/lib/canvas-selection";

import { LayersPanel } from "./layers-panel";
import { GuestScreensOptions } from "./guest-screens-options";
import { GuestScreenPreview } from "./guest-screen-preview";
import {
  applyMobileOrder,
  buildMobileStack,
  mobileOrderEntries,
  mobileVisibilityPatch,
  moveInList,
} from "@/lib/site-mobile";
import {
  SECTION_KINDS,
  buildSection,
  insertSection,
  type HotelSiteData,
  type SectionKind,
} from "@/lib/site-sections";
import {
  BUTTON_VARIANTS,
  IMAGE_CORNERS,
  buttonPaint,
  buttonRadius,
  cornerRadius,
  TEXT_STYLES,
  activeTextStyle,
  imageCorner,
  imageFit,
  imagesMissingAlt,
  missingAltMessage,
  textStylePatch,
} from "@/lib/site-object-style";

const inputClass =
  "w-full rounded border border-stone-300 px-2 py-1 text-xs text-stone-800 outline-none focus:border-brand-800";

/**
 * Reloj del historial. Vive fuera del componente porque solo se usa desde
 * manejadores de eventos (nunca durante el render).
 */
/** Editor simplificado en pantallas de teléfono (Paquete 19, Fase D). */
const PHONE_QUERY = "(max-width: 639px)";

function subscribePhone(onChange: () => void) {
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const NARROW_SHELL_QUERY = "(max-width: 1279px)";

function subscribeNarrowShell(onChange: () => void) {
  const media = window.matchMedia(NARROW_SHELL_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** Tipo de dato al reordenar la pila celular arrastrando. */
const MOBILE_DRAG_TYPE = "application/x-tuhotel-mobile-order";

/** Tipo de dato al arrastrar una sección lista al lienzo. */
const SECTION_DRAG_TYPE = "application/x-tuhotel-section";

/** Paneles del riel izquierdo del editor. */
type RailPanel = "add" | "layers" | "pages" | "style" | "assistant";

function nowMs(): number {
  return Date.now();
}

type PropsTab = "contenido" | "diseno" | "posicion";

/** Sección plegable del panel de propiedades (abierta por defecto). Con `tab`, solo se muestra en esa pestaña. */
function Section({
  title,
  children,
  defaultOpen = true,
  tab,
  activeTab,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  tab?: PropsTab;
  activeTab?: PropsTab;
}) {
  if (tab && activeTab && tab !== activeTab) return null;
  return (
    <details
      open={defaultOpen}
      className="group border-t border-[var(--sit-line,#E4E4DF)] pt-2 first:border-t-0 first:pt-0"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between py-0.5 text-xs font-semibold uppercase text-stone-500 [&::-webkit-details-marker]:hidden">
        {title}
        <span className="inline-flex text-stone-400 transition-transform group-open:rotate-180">
          <SiteIcon name="chevronDown" className="h-3.5 w-3.5" />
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
    <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
      {label}
      <input
        type="number"
        value={Math.round(value)}
        min={min}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className={`${inputClass} tabular-nums disabled:bg-stone-100 disabled:text-stone-400`}
      />
      {hint && <span className="text-xs font-normal tabular-nums text-stone-400">{hint}</span>}
    </label>
  );
}

/** Colores del tema a un toque + selector libre (Paquete 19, Fase B). */
function ThemeColorPicker({
  label,
  value,
  theme,
  onChange,
}: {
  label: string;
  value: string;
  theme: Theme;
  onChange: (v: string) => void;
}) {
  const swatches: Array<[string, string]> = [
    ["Principal", theme.primary],
    ["Acento", theme.accent],
    ["Texto", theme.text],
    ["Fondo", theme.background],
    ["Blanco", "#ffffff"],
  ];
  const current = value.toLowerCase();
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-stone-500">{label}</p>
      <div className="flex items-center gap-1.5">
        {swatches.map(([name, color]) => {
          const pressed = current === color.toLowerCase();
          return (
            <button
              key={name}
              type="button"
              onClick={() => onChange(color)}
              aria-label={`${label}: ${name}`}
              aria-pressed={pressed}
              title={`${name} del tema`}
              className={`h-6 w-6 rounded-full border border-stone-300 ${
                pressed ? "ring-2 ring-brand-800 ring-offset-1" : ""
              }`}
              style={{ background: color }}
            />
          );
        })}
        <label className="ml-1 flex items-center gap-1 text-xs text-stone-500" title="Otro color">
          <input
            type="color"
            aria-label={`${label}: otro color`}
            value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
            onChange={(e) => onChange(e.target.value)}
            className="h-6 w-7 cursor-pointer rounded border border-stone-300 bg-white p-0"
          />
          Otro
        </label>
      </div>
    </div>
  );
}

/** Vista previa del botón en el editor del teléfono. */
function buttonPreviewStyle(obj: CanvasObject, primary: string): React.CSSProperties {
  return { ...buttonPaint(obj, primary), borderRadius: buttonRadius(obj) };
}

/** Grupo de opciones a un toque (estilos, recorte, esquinas, aspecto). */
function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T | null;
  onChange: (id: T) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-stone-500">{label}</p>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            aria-pressed={value === option.id}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
              value === option.id
                ? "border-brand-800 bg-[var(--sit-accent,#134E48)] text-white"
                : "border-stone-300 text-stone-700 hover:bg-stone-100"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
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
    <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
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
  return objectDisplayName(o);
}

/** ¿El color de texto es demasiado claro sobre la tarjeta blanca de la lista del teléfono? */
function textColorIsLight(hex: string | undefined): boolean {
  if (!hex) return false;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

function layerIcon(o: CanvasObject): SiteIconName {
  if (o.type === "text") return "text";
  if (o.type === "image") return "image";
  if (o.type === "carousel") return "carousel";
  if (o.type === "button") return "button";
  if (o.type === "shape") return o.shape === "ellipse" ? "ellipse" : o.shape === "line" ? "line" : "rect";
  if (o.type === "path") return "pen";
  if (o.type === "video") return "video";
  return "calendar";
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

function AlignIcon({
  kind,
  light = false,
  className = "h-4 w-4",
}: {
  kind: AlignKind;
  light?: boolean;
  className?: string;
}) {
  const bar = light ? "#ffffff" : "#1c1917";
  const obj = light ? "#d6d3d1" : "#a8a29e";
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
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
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
    <div className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
      <div className="flex items-center justify-between">
        <span>{label}</span>
        <label className="flex items-center gap-1 text-xs font-normal text-stone-500">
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
      className="relative overflow-hidden rounded-md border border-[var(--sit-line,#E4E4DF)]"
      style={{
        aspectRatio: `${canvas.width} / ${canvas.height}`,
        height: "100%",
        backgroundColor: canvas.background,
      }}
    >
      {canvas.objects.filter((o) => !o.hidden).map((o) => (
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

export type SavedWebsiteTemplate = {
  id: string;
  name: string;
  content: WebsiteContent;
  created_at: string;
};

const formatSavedDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

/**
 * Barra flotante de alineación con varios elegidos (Fase 2B): «Entre ellos»
 * o «Al lienzo», arriba del lienzo sin tapar la barrita de selección ni el
 * zoom. Lo que no entra en el ancho visible del lienzo va en el botón «Más»
 * (consultas de contenedor del propio envoltorio).
 */
function AlignBar({
  alignMode,
  onAlignMode,
  movables,
  keyId,
  onReferenceChange,
  onAlignTo,
  onAlignBetween,
  onDistribute,
  onBringFront,
  onSendBack,
  onToggleLock,
  lockLabel,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
  canGroup,
  canUngroup,
  leftInset,
}: {
  alignMode: "lienzo" | "entre";
  onAlignMode: (modo: "lienzo" | "entre") => void;
  movables: CanvasObject[];
  keyId: string | null;
  onReferenceChange: (id: string) => void;
  onAlignTo: (kind: AlignKind) => void;
  onAlignBetween: (kind: AlignKind) => void;
  onDistribute: (axis: "x" | "y") => void;
  onBringFront: () => void;
  onSendBack: () => void;
  onToggleLock: () => void;
  lockLabel: string;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  canGroup: boolean;
  canUngroup: boolean;
  leftInset: number;
}) {
  const [masAbierto, setMasAbierto] = useState(false);
  const btn =
    "pointer-events-auto grid h-8 w-8 shrink-0 place-items-center rounded text-white outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-not-allowed disabled:opacity-40 @max-[480px]:h-7 @max-[480px]:w-7";
  const itemMenu =
    "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-white outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70";
  const titulosLienzo: Record<AlignKind, string> = {
    left: "Alinear a la izquierda",
    hcenter: "Centrar horizontal",
    right: "Alinear a la derecha",
    top: "Alinear arriba",
    vcenter: "Centrar vertical",
    bottom: "Alinear abajo",
  };
  const titulosEntre: Record<AlignKind, string> = {
    left: "Alinear a la izquierda de la referencia",
    hcenter: "Centrar horizontalmente con la referencia",
    right: "Alinear a la derecha de la referencia",
    top: "Alinear arriba de la referencia",
    vcenter: "Centrar verticalmente con la referencia",
    bottom: "Alinear abajo de la referencia",
  };
  const kinds: AlignKind[] = ["left", "hcenter", "right", "top", "vcenter", "bottom"];
  const cerrar = () => setMasAbierto(false);
  const accionMenu = (fn: () => void) => () => {
    fn();
    cerrar();
  };

  const referenciaSelect = (
    <label className="pointer-events-auto flex shrink-0 items-center gap-1 text-xs text-white/70 @max-[820px]:hidden">
      Referencia
      <select
        aria-label="Referencia"
        value={keyId ?? ""}
        onChange={(e) => onReferenceChange(e.target.value)}
        disabled={!keyId}
        title="Objeto contra el que se alinea; por defecto el último seleccionado"
        className="h-8 w-28 rounded bg-stone-800 px-1 text-xs text-white outline-none focus:ring-1 focus:ring-white/60"
      >
        {movables.map((o) => (
          <option key={o.id} value={o.id}>
            {objectDisplayName(o)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div
      className="@container pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-3"
      style={leftInset ? { paddingLeft: leftInset + 12 } : undefined}
    >
      <div
        role="toolbar"
        aria-label="Alinear selección"
        data-testid="align-bar"
        className="pointer-events-none relative flex max-w-full items-center gap-1 overflow-visible rounded-[12px] bg-[#16181D] px-2 py-1.5 text-white shadow-lg"
      >
        <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Modo de alineación">
          {(
            [
              ["entre", "Entre ellos"],
              ["lienzo", "Al lienzo"],
            ] as const
          ).map(([modo, etiqueta]) => (
            <button
              key={modo}
              type="button"
              aria-pressed={alignMode === modo}
              onClick={() => onAlignMode(modo)}
              className={`pointer-events-auto h-8 shrink-0 rounded px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-white/70 @max-[480px]:h-7 @max-[480px]:px-1.5 @max-[480px]:text-[11px] ${
                alignMode === modo ? "bg-white/20 font-bold" : "hover:bg-white/10"
              }`}
            >
              {etiqueta}
            </button>
          ))}
        </div>
        <span className="mx-0.5 h-5 w-px shrink-0 bg-white/20" />
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => (alignMode === "lienzo" ? onAlignTo(k) : onAlignBetween(k))}
            title={alignMode === "lienzo" ? titulosLienzo[k] : titulosEntre[k]}
            aria-label={alignMode === "lienzo" ? titulosLienzo[k] : titulosEntre[k]}
            className={`${btn} ${k === "right" || k === "vcenter" || k === "bottom" ? "@max-[480px]:hidden" : ""}`}
          >
            <AlignIcon kind={k} light className="h-5 w-5" />
          </button>
        ))}
        <span className="mx-0.5 h-5 w-px shrink-0 bg-white/20 @max-[640px]:hidden" />
        <span className="flex shrink-0 items-center gap-1 @max-[640px]:hidden">
          <button
            type="button"
            onClick={onBringFront}
            title="Traer al frente"
            aria-label="Traer al frente"
            className={btn}
          >
            <SiteIcon name="bringFront" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onSendBack}
            title="Enviar atrás"
            aria-label="Enviar atrás"
            className={btn}
          >
            <SiteIcon name="sendBack" className="h-5 w-5" />
          </button>
        </span>
        {alignMode === "entre" && referenciaSelect}
        {alignMode === "entre" && (
          <span className="flex shrink-0 items-center gap-1 @max-[820px]:hidden">
            <button
              type="button"
              onClick={() => onDistribute("x")}
              disabled={movables.length < 3}
              title="Distribuir horizontalmente (espacios iguales)"
              aria-label="Distribuir horizontalmente"
              className={btn}
            >
              <SiteIcon name="swapH" className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => onDistribute("y")}
              disabled={movables.length < 3}
              title="Distribuir verticalmente (espacios iguales)"
              aria-label="Distribuir verticalmente"
              className={btn}
            >
              <SiteIcon name="swapV" className="h-5 w-5" />
            </button>
          </span>
        )}
        <span className="flex shrink-0 items-center gap-1 @max-[640px]:hidden">
          {canGroup && (
            <button
              type="button"
              onClick={onGroup}
              title="Agrupar (Ctrl+G)"
              aria-label="Agrupar selección"
              className={btn}
            >
              <SiteIcon name="group" className="h-5 w-5" />
            </button>
          )}
          {canUngroup && (
            <button
              type="button"
              onClick={onUngroup}
              title="Desagrupar (Ctrl+Shift+G)"
              aria-label="Desagrupar"
              className={btn}
            >
              <SiteIcon name="ungroup" className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleLock}
            title={lockLabel === "Desbloquear selección" ? "Desbloquear seleccionados" : "Bloquear seleccionados"}
            aria-label={lockLabel}
            className={btn}
          >
            <SiteIcon name={lockLabel === "Desbloquear selección" ? "unlock" : "lock"} className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicar (Ctrl+D)"
            aria-label="Duplicar selección"
            className={btn}
          >
            <SiteIcon name="copy" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Eliminar seleccionados (Supr)"
            aria-label="Eliminar selección"
            className={`${btn} hover:bg-red-500/30`}
          >
            <SiteIcon name="trash" className="h-5 w-5" />
          </button>
        </span>
        <div className="relative hidden shrink-0 @max-[820px]:block">
          <button
            type="button"
            aria-expanded={masAbierto}
            aria-haspopup="menu"
            onClick={() => setMasAbierto((v) => !v)}
            className="pointer-events-auto flex h-8 items-center gap-0.5 rounded px-2 text-xs font-semibold outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70 @max-[480px]:h-7 @max-[480px]:px-1.5"
          >
            Más
            <SiteIcon name="chevronDown" className="h-4 w-4" />
          </button>
          {masAbierto && (
            <>
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                className="fixed inset-0 z-40 cursor-default"
                onClick={cerrar}
              />
              <div
                role="menu"
                aria-label="Más acciones de la selección"
                className="pointer-events-auto absolute top-full right-0 z-50 mt-1 flex w-60 flex-col gap-0.5 rounded-[12px] bg-[#16181D] p-1 shadow-xl"
              >
                {alignMode === "entre" && (
                  <>
                    <label className="flex items-center gap-1 px-2 py-1 text-xs text-white/70">
                      Referencia
                      <select
                        aria-label="Referencia"
                        value={keyId ?? ""}
                        onChange={(e) => onReferenceChange(e.target.value)}
                        disabled={!keyId}
                        className="h-8 min-w-0 flex-1 rounded bg-stone-800 px-1 text-xs text-white outline-none focus:ring-1 focus:ring-white/60"
                      >
                        {movables.map((o) => (
                          <option key={o.id} value={o.id}>
                            {objectDisplayName(o)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={movables.length < 3}
                      onClick={accionMenu(() => onDistribute("x"))}
                      className={`${itemMenu} disabled:opacity-40`}
                    >
                      <SiteIcon name="swapH" className="h-4 w-4" /> Distribuir horizontalmente
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={movables.length < 3}
                      onClick={accionMenu(() => onDistribute("y"))}
                      className={`${itemMenu} disabled:opacity-40`}
                    >
                      <SiteIcon name="swapV" className="h-4 w-4" /> Distribuir verticalmente
                    </button>
                  </>
                )}
                {(["right", "vcenter", "bottom"] as AlignKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="menuitem"
                    onClick={accionMenu(() =>
                      alignMode === "lienzo" ? onAlignTo(k) : onAlignBetween(k),
                    )}
                    className={`${itemMenu} @min-[481px]:hidden`}
                  >
                    <AlignIcon kind={k} light className="h-4 w-4" />
                    {alignMode === "lienzo" ? titulosLienzo[k] : titulosEntre[k]}
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  onClick={accionMenu(onBringFront)}
                  className={`${itemMenu} @min-[641px]:hidden`}
                >
                  <SiteIcon name="bringFront" className="h-4 w-4" /> Traer al frente
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={accionMenu(onSendBack)}
                  className={`${itemMenu} @min-[641px]:hidden`}
                >
                  <SiteIcon name="sendBack" className="h-4 w-4" /> Enviar atrás
                </button>
                {canGroup && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={accionMenu(onGroup)}
                    className={`${itemMenu} @min-[641px]:hidden`}
                  >
                    <SiteIcon name="group" className="h-4 w-4" /> Agrupar
                  </button>
                )}
                {canUngroup && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={accionMenu(onUngroup)}
                    className={`${itemMenu} @min-[641px]:hidden`}
                  >
                    <SiteIcon name="ungroup" className="h-4 w-4" /> Desagrupar
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={accionMenu(onToggleLock)}
                  className={`${itemMenu} @min-[641px]:hidden`}
                >
                  <SiteIcon
                    name={lockLabel === "Desbloquear selección" ? "unlock" : "lock"}
                    className="h-4 w-4"
                  />{" "}
                  {lockLabel}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={accionMenu(onDuplicate)}
                  className={`${itemMenu} @min-[641px]:hidden`}
                >
                  <SiteIcon name="copy" className="h-4 w-4" /> Duplicar
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={accionMenu(onDelete)}
                  className={`${itemMenu} hover:bg-red-500/30 @min-[641px]:hidden`}
                >
                  <SiteIcon name="trash" className="h-4 w-4" /> Eliminar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function WebsiteEditor({
  hotelId,
  hotelName,
  hotelData,
  siteSlug,
  initialDraft,
  sitePublished: initialSitePublished,
  hasChanges: initialHasChanges,
  aiEnabled = false,
  aiMode = "mock",
  savedTemplates: initialSavedTemplates = [],
  canDirectPublish = true,
  canApprove = false,
  pendingInfo = null,
}: {
  hotelId: string;
  /** Nombre del hotel para la barra superior. */
  hotelName: string;
  /** Datos de Ajustes (nombre, WhatsApp, dirección, email) para el primer arranque y las secciones. */
  hotelData: HotelSiteData;
  /** Slug público del hotel para abrir el sitio real (`/h/{slug}`). */
  siteSlug: string;
  initialDraft: WebsiteContent;
  sitePublished: boolean;
  hasChanges: boolean;
  /** Muestra la pestaña del asistente (AI_ENABLED). */
  aiEnabled?: boolean;
  /** `openai` si hay proveedor real configurado; `mock` usa solo el motor local. */
  aiMode?: "mock" | "openai";
  /** Plantillas propias ya guardadas del hotel (M10), más recientes primero. */
  savedTemplates?: SavedWebsiteTemplate[];
  /** Publica directo (admin del hotel o global); si no, propone para aprobación (M14). */
  canDirectPublish?: boolean;
  /** Puede aprobar/rechazar la propuesta pendiente (admin distinto del autor). */
  canApprove?: boolean;
  /** Propuesta de publicación pendiente, si hay. */
  pendingInfo?: { at: string; byName: string | null; isMine: boolean } | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<WebsiteContent>(initialDraft);
  const [sitePublished, setSitePublishedState] = useState(initialSitePublished);
  const [hasChanges, setHasChanges] = useState(initialHasChanges);
  const [message, setMessage] = useState("");
  const [videoLinkError, setVideoLinkError] = useState<string | null>(null);
  /** Botones sin destino al pedir publicar: se pregunta antes (aviso no bloqueante, A6). */
  const [brokenPublish, setBrokenPublish] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  /** Referencia elegida a mano para alinear; si no sigue en la selección se usa el último seleccionado. */
  const [referenceId, setReferenceId] = useState<string | null>(null);
  /** Modo de la barra flotante de alineación con varios elegidos (Fase 2B). */
  const [alignMode, setAlignMode] = useState<"lienzo" | "entre">("entre");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [savedTemplates, setSavedTemplates] = useState<SavedWebsiteTemplate[]>(initialSavedTemplates);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [restoreConfirmId, setRestoreConfirmId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  /** Primer arranque (sitio vacío): 1 = elegir plantilla, 2 = datos del hotel. */
  const [startStep, setStartStep] = useState<null | 1 | 2>(() => (isBlankSite(initialDraft) ? 1 : null));
  const [startTemplate, setStartTemplate] = useState<string>(SITE_TEMPLATES[0]?.id ?? "blank");
  const [startSiteType, setStartSiteType] = useState<SiteType>("single");
  const [startData, setStartData] = useState<HotelSiteData>(hotelData);
  const [startLogo, setStartLogo] = useState<string | undefined>(undefined);
  /** Teléfono: objeto abierto en la hoja inferior. */
  const isPhone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
  const narrowShell = useSyncExternalStore(
    subscribeNarrowShell,
    () => window.matchMedia(NARROW_SHELL_QUERY).matches,
    () => false,
  );
  const [phoneEditId, setPhoneEditId] = useState<string | null>(null);
  const phoneFileRef = useRef<HTMLInputElement>(null);
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");
  /** Pantalla del huésped en edición (Etapa 2); null = lienzo del sitio como siempre. */
  const [guestScreen, setGuestScreen] = useState<GuestEditorScreen | null>(null);
  const [guestPart, setGuestPart] = useState<string | null>(null);
  // Pestaña de propiedades recordada en este navegador (Fase 1).
  const storedPropsTab = useSyncExternalStore(
    () => () => {},
    (): PropsTab => {
      try {
        const v = window.localStorage.getItem("tuhotel.editor.propsTab");
        return v === "diseno" || v === "posicion" ? v : "contenido";
      } catch {
        return "contenido";
      }
    },
    (): PropsTab => "contenido",
  );
  const [propsTabOverride, setPropsTabOverride] = useState<PropsTab | null>(null);
  const propsTab: PropsTab = propsTabOverride ?? storedPropsTab;
  const selectPropsTab = (tab: PropsTab) => {
    setPropsTabOverride(tab);
    try {
      window.localStorage.setItem("tuhotel.editor.propsTab", tab);
    } catch {
      // Sin almacenamiento: vale solo para esta visita.
    }
  };
  const [railPanel, setRailPanel] = useState<RailPanel | null>("add");
  /** Con el panel del riel superpuesto abierto, las barras flotantes se centran en lo visible del lienzo. */
  const leftInset = railPanel && narrowShell ? 312 : 0;
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [canvasScale, setCanvasScale] = useState(1);
  const canvasRef = useRef<CanvasController | null>(null);
  /** Popover de enlace de la barrita sobre la selección (id del objeto). */
  const [linkPopoverFor, setLinkPopoverFor] = useState<string | null>(null);
  const selectionFileRef = useRef<HTMLInputElement>(null);
  const imagePanelFileRef = useRef<HTMLInputElement>(null);
  const [activePage, setActivePage] = useState(0);
  /** Vista general de páginas («Páginas») o edición de una página («Editar»). Solo en sitios multi. */
  const [editorMode, setEditorMode] = useState<"pages" | "edit">("edit");
  const [showHelp, setShowHelp] = useState(false);
  /** Punto en el «?» hasta que se abre la ayuda por primera vez. */
  const [helpUnseen, setHelpUnseen] = useState(false);

  // Ayuda de primer uso: ya no es un cartel fijo, solo marca el «?» de la barra.
  useEffect(() => {
    let unseen = true;
    try {
      unseen = window.localStorage.getItem("tuhotel.editor.help.v1") !== "off";
    } catch {
      unseen = true;
    }
    if (!unseen) return;
    // En un frame aparte: el servidor no conoce el almacenamiento del navegador.
    const raf = window.requestAnimationFrame(() => setHelpUnseen(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  function openHelp() {
    setShowHelp((open) => !open);
    setHelpUnseen(false);
    try {
      window.localStorage.setItem("tuhotel.editor.help.v1", "off");
    } catch {
      // sin almacenamiento: el punto vuelve en la próxima visita
    }
  }

  const isMulti = draft.siteType === "multi";
  const boardMode = isMulti && editorMode === "pages";
  const pages = contentPages(draft);
  const activeCanvas = pages[Math.min(activePage, pages.length - 1)].canvas;

  const selected = selectedIds.length === 1 ? activeCanvas.objects.find((o) => o.id === selectedIds[0]) ?? null : null;
  const propsAvailableTabs: PropsTab[] = selected
    ? [
        "contenido",
        ...(selected.type === "text" || selected.type === "image" || selected.type === "button"
          ? (["diseno"] as PropsTab[])
          : []),
        "posicion",
      ]
    : ["contenido", "posicion"];
  const effectiveTab: PropsTab = propsAvailableTabs.includes(propsTab) ? propsTab : "contenido";
  const multiSelected = selectedIds.length > 1;
  const alignMovables = activeCanvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
  const alignKey =
    alignMovables.find((o) => o.id === referenceId) ??
    alignMovables.find((o) => o.id === selectedIds[selectedIds.length - 1]) ??
    alignMovables[alignMovables.length - 1] ??
    null;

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
   * Guardado automático del borrador (Paquete 19, Fase A): 1,5 s después del
   * último cambio, con `saveDraft`; nunca publica. El contenido inicial no se
   * vuelve a guardar.
   */
  const [saveStatus, setSaveStatus] = useState<AutosaveStatus>({ kind: "idle" });
  const [nowTick, setNowTick] = useState(() => Date.now());
  const autosaveRef = useRef<Autosave<WebsiteContent> | null>(null);
  const lastNotified = useRef<WebsiteContent>(initialDraft);
  useEffect(() => {
    const autosave = createAutosave<WebsiteContent>({
      save: (content) => saveDraft(hotelId, content),
      onStatus: (status) => {
        setSaveStatus(status);
        setNowTick(Date.now());
      },
    });
    autosaveRef.current = autosave;
    return () => {
      autosave.dispose();
      autosaveRef.current = null;
    };
  }, [hotelId]);
  useEffect(() => {
    if (draft === lastNotified.current) return;
    lastNotified.current = draft;
    autosaveRef.current?.notify(draft);
  }, [draft]);
  // Refresca «Guardado hace N s».
  useEffect(() => {
    if (saveStatus.kind !== "saved") return;
    const id = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [saveStatus]);
  // Avisar antes de cerrar o recargar con cambios que no llegaron al servidor.
  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!autosaveRef.current?.hasUnsaved()) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Los menús de la barra («%» y «⋯») se cierran al tocar afuera o con Esc.
  useEffect(() => {
    if (!zoomMenuOpen && !moreMenuOpen && !showHelp) return;
    function close(event: Event) {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
      } else if (event.target instanceof Element && event.target.closest("[data-menu-root]")) {
        return;
      }
      setZoomMenuOpen(false);
      setMoreMenuOpen(false);
      setShowHelp(false);
    }
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [zoomMenuOpen, moreMenuOpen, showHelp]);

  /** «← Panel»: guarda lo pendiente antes de salir; si no se puede, pregunta. */
  async function leaveToPanel(event: React.MouseEvent<HTMLAnchorElement>) {
    const autosave = autosaveRef.current;
    if (!autosave?.hasUnsaved()) return;
    event.preventDefault();
    await autosave.flush().catch(() => undefined);
    if (
      !autosave.hasUnsaved() ||
      window.confirm("Hay cambios que todavía no se guardaron. ¿Salir igual?")
    ) {
      router.push("/dashboard");
    }
  }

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
  /**
   * Gesto en curso en el lienzo (mover/estirar/girar): todos sus cambios son
   * un solo paso de deshacer desde que se aprieta hasta que se suelta, aunque
   * haya pausas largas en el medio (sin depender de la ventana de 400 ms).
   */
  const gestureRef = useRef<string | null>(null);
  const gestureSeq = useRef(0);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });

  function syncHistory() {
    const h = history.current;
    setHistoryState({ canUndo: h.past.length > 0, canRedo: h.future.length > 0 });
  }

  function applyDraft(next: WebsiteContent, coalesce = true, explicitKey?: string | null) {
    const h = history.current;
    const now = nowMs();
    // Clave explícita (p. ej. tipeo seguido en un campo de las pantallas del
    // huésped): agrupa con la misma ventana que el resto del editor.
    const key =
      explicitKey !== undefined ? explicitKey : coalesce ? continuousKey(draftRef.current, next) : null;
    const merge =
      key !== null &&
      key === h.lastKey &&
      (key.startsWith("gesture:") || now - h.lastAt < COALESCE_MS);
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

  // Esc sin nada seleccionado en «Editar» vuelve a la vista general de páginas.
  // El estado se copia al confirmar cada render (layout effect) y el listener es
  // uno solo: así Esc nunca usa el estado de un render anterior.
  const escapeToPages = useRef(false);
  useLayoutEffect(() => {
    escapeToPages.current =
      isMulti &&
      editorMode === "edit" &&
      viewMode === "desktop" &&
      selectedIds.length === 0 &&
      !templatesOpen &&
      startStep === null &&
      !zoomMenuOpen &&
      !moreMenuOpen &&
      !showHelp &&
      linkPopoverFor === null;
  });
  useEffect(() => {
    function onEscape(e: KeyboardEvent) {
      if (e.key !== "Escape" || !escapeToPages.current) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      // un selector cerrado no usa Esc; los campos de texto sí
      if (tag === "INPUT" || tag === "TEXTAREA" || t?.isContentEditable) return;
      escapeToPages.current = false;
      setEditorMode("pages");
    }
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, []);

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
    if (gestureRef.current) {
      applyDraft(commitActive({ objects }), true, gestureRef.current);
    } else {
      setCanvas({ objects });
    }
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

  /**
   * Contenido de la barrita negra sobre la selección (Paquete 19, Fase A):
   * textos → fuente, tamaño, negrita, color y enlace; imágenes → cambiar foto
   * y enlace; botones → texto y acción. Usa los mismos datos que el panel.
   */
  function selectionToolbarContent(obj: CanvasObject): React.ReactNode {
    if (obj.locked) return null;
    const barInput =
      "h-7 rounded bg-stone-800 px-1.5 text-xs text-white outline-none focus:ring-1 focus:ring-white/60";
    const barButton = "h-7 rounded px-2 text-xs hover:bg-white/15";
    const linkOpen = linkPopoverFor === obj.id;
    const linkButton = (label: React.ReactNode) => (
      <div className="relative">
        <button
          type="button"
          onClick={() => setLinkPopoverFor(linkOpen ? null : obj.id)}
          aria-expanded={linkOpen}
          className={`${barButton} ${selectedLinkValue(obj) ? "text-sky-300" : ""}`}
          title={obj.type === "button" ? "Qué pasa al tocar el botón" : "Enlace del objeto"}
        >
          {label}
        </button>
        {linkOpen && (
          <div className="absolute left-0 top-9 z-40 w-64 rounded-lg border border-[var(--sit-line,#E4E4DF)] bg-white p-3 text-stone-800 shadow-xl">
            <LinkEditor
              link={selectedLinkValue(obj)}
              isButton={obj.type === "button"}
              pages={pages}
              onChange={(link) => setObjectLink(obj.id, link)}
            />
            <button
              type="button"
              onClick={() => setLinkPopoverFor(null)}
              className="mt-2 rounded border border-stone-300 px-2 py-0.5 text-xs hover:bg-stone-100"
            >
              Listo
            </button>
          </div>
        )}
      </div>
    );

    if (obj.type === "text") {
      return (
        <>
          <select
            aria-label="Fuente"
            value={obj.fontFamily ?? ""}
            onChange={(e) => updateObject(obj.id, { fontFamily: e.target.value || undefined })}
            className={`${barInput} max-w-[120px]`}
          >
            <option value="">Fuente del tema</option>
            {SITE_FONTS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <input
            type="number"
            aria-label="Tamaño de letra"
            min={8}
            max={400}
            value={obj.fontSize ?? 24}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 8) updateObject(obj.id, { fontSize: v });
            }}
            className={`${barInput} w-14`}
          />
          <button
            type="button"
            onClick={() => updateObject(obj.id, { bold: !obj.bold })}
            aria-label="Negrita"
            aria-pressed={Boolean(obj.bold)}
            className={`${barButton} font-bold ${obj.bold ? "bg-white/20" : ""}`}
          >
            N
          </button>
          <label className="flex h-7 items-center" title="Color del texto">
            <span className="sr-only">Color del texto</span>
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(obj.color ?? "") ? obj.color : "#22302c"}
              onChange={(e) => updateObject(obj.id, { color: e.target.value })}
              className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </label>
          <span className="mx-0.5 h-5 w-px bg-white/20" />
          {linkButton(
            <>
              <SiteIcon name="chain" className="mr-1 inline h-4 w-4 align-[-3px]" />
              Enlace
            </>,
          )}
        </>
      );
    }

    if (obj.type === "image") {
      return (
        <>
          <button type="button" onClick={() => selectionFileRef.current?.click()} className={barButton}>
            Cambiar foto
          </button>
          <input
            ref={selectionFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const url = await uploadFile(file);
              if (url) updateObject(obj.id, { url });
            }}
          />
          <span className="mx-0.5 h-5 w-px bg-white/20" />
          {linkButton(
            <>
              <SiteIcon name="chain" className="mr-1 inline h-4 w-4 align-[-3px]" />
              Enlace
            </>,
          )}
        </>
      );
    }

    if (obj.type === "button") {
      return (
        <>
          <input
            aria-label="Texto del botón"
            value={obj.label ?? ""}
            placeholder="Reservar"
            onChange={(e) => updateObject(obj.id, { label: e.target.value })}
            className={`${barInput} w-36`}
          />
          {linkButton(
            <>
              Acción <SiteIcon name="chevronDown" className="inline h-4 w-4 align-[-3px]" />
            </>,
          )}
        </>
      );
    }

    return null;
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
    // Si al borrar un grupo queda con un solo objeto, se deshace en el mismo paso.
    setObjects(
      dissolveSingletonGroups(
        activeCanvas.objects.filter((o) => !borrables.some((b) => b.id === o.id)),
      ),
    );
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

  /** Capas (Fase 2A): mostrar/ocultar en un solo paso de deshacer. */
  function setObjectsHidden(ids: string[], hidden: boolean) {
    applyDraft(
      commitActive({ objects: withObjectsHidden(activeCanvas.objects, ids, hidden) }),
      false,
    );
  }

  /** Capas (Fase 2A): renombrar en un solo paso (sin cambio, sin paso). */
  function renameLayerObject(id: string, name: string) {
    const next = withObjectName(activeCanvas.objects, id, name);
    if (next === activeCanvas.objects) return;
    applyDraft(commitActive({ objects: next }), false);
  }

  /** Capas (Fase 2A): reordenar la pila en un solo paso. */
  function reorderLayers(nextObjects: CanvasObject[]) {
    if (nextObjects === activeCanvas.objects) return;
    applyDraft(commitActive({ objects: nextObjects }), false);
  }

  /** Capas (Fase 2A): clic selecciona el objeto o su grupo; Shift suma o quita el grupo. */
  function toggleLayerSelect(id: string, additive: boolean) {
    const obj = activeCanvas.objects.find((o) => o.id === id);
    if (!obj) return;
    setSelectedIds((ids) => {
      const grupo = obj.groupId
        ? activeCanvas.objects.filter((x) => x.groupId === obj.groupId).map((x) => x.id)
        : [obj.id];
      if (!additive) return grupo;
      const yaEstaba = grupo.every((x) => ids.includes(x));
      return yaEstaba
        ? ids.filter((x) => !grupo.includes(x))
        : [...ids, ...grupo.filter((x) => !ids.includes(x))];
    });
  }

  /** Agrupa la selección: al tocar uno se seleccionan y mueven todos. */
  function groupSelected() {
    if (selectedIds.length < 2) return;
    const gid = newObjectId();
    const d = draftRef.current;
    applyDraft(
      commitActive({
        objects: groupObjects(d.canvas.objects, selectedIds, gid),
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

  /** Reparte los objetos dejando los extremos quietos y los espacios iguales entre sí. */
  function distribute(axis: "x" | "y") {
    if (
      activeCanvas.objects.filter((o) => selectedIds.includes(o.id) && !o.locked && !o.hidden)
        .length < 3
    ) {
      return;
    }
    const next = distributeSelection(activeCanvas.objects, selectedIds, axis);
    if (next !== activeCanvas.objects) setObjects(next);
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

  /**
   * Panel «Orden en celular» (Paquete 19, Fase D): arrastrar o usar las
   * flechas para ordenar la pila del celular, y el ojo para ocultar solo ahí.
   */
  function mobileOrderPanel() {
    const entries = mobileOrderEntries(activeCanvas.objects);
    const visible = entries.filter((entry) => !entry.hidden);
    const hidden = entries.filter((entry) => entry.hidden);
    const reorder = (from: number, to: number) => {
      const ids = moveInList(visible.map((entry) => entry.object.id), from, to);
      applyDraft(commitActive({ objects: applyMobileOrder(activeCanvas.objects, ids) }), false);
    };
    const setVisible = (obj: CanvasObject, show: boolean) => {
      applyDraft(
        commitActive({
          objects: activeCanvas.objects.map((o) => (o.id === obj.id ? { ...o, ...mobileVisibilityPatch(o, show) } : o)),
        }),
        false,
      );
    };
    const label = (obj: CanvasObject) => layerLabel(obj);
    return (
      <aside
        aria-label="Orden en celular"
        className="flex w-72 shrink-0 flex-col overflow-y-auto rounded-xl border border-[var(--sit-line,#E4E4DF)] bg-white p-3"
      >
        <h2 className="text-xs font-semibold uppercase text-stone-500">Orden en celular</h2>
        <p className="mb-2 mt-0.5 text-xs leading-snug text-stone-400">
          Arrastrá para cambiar el orden en el teléfono. El ojo oculta un elemento solo en celular;
          en la compu se sigue viendo.
        </p>
        <ol className="space-y-1" aria-label="Elementos visibles en celular">
          {visible.map((entry, index) => (
            <li
              key={entry.object.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(MOBILE_DRAG_TYPE, String(index));
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes(MOBILE_DRAG_TYPE)) e.preventDefault();
              }}
              onDrop={(e) => {
                const from = Number(e.dataTransfer.getData(MOBILE_DRAG_TYPE));
                if (Number.isInteger(from)) {
                  e.preventDefault();
                  reorder(from, index);
                }
              }}
              data-mobile-entry={entry.object.id}
              className="flex cursor-grab items-center gap-1 rounded-lg border border-[var(--sit-line,#E4E4DF)] bg-white px-1.5 py-1 text-xs active:cursor-grabbing"
            >
              <span className="text-stone-300" aria-hidden="true">⋮⋮</span>
              <span className="min-w-0 flex-1 truncate" title={label(entry.object)}>
                {label(entry.object)}
                {entry.texts.length > 0 && (
                  <span className="text-stone-400"> + {entry.texts.length} texto{entry.texts.length === 1 ? "" : "s"}</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => reorder(index, index - 1)}
                disabled={index === 0}
                aria-label={`Subir ${layerLabel(entry.object)}`}
                className="rounded px-1 hover:bg-stone-100 disabled:opacity-30"
              >
                <SiteIcon name="arrowUp" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => reorder(index, index + 1)}
                disabled={index === visible.length - 1}
                aria-label={`Bajar ${layerLabel(entry.object)}`}
                className="rounded px-1 hover:bg-stone-100 disabled:opacity-30"
              >
                <SiteIcon name="arrowDown" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setVisible(entry.object, false)}
                aria-label={`Ocultar en celular: ${layerLabel(entry.object)}`}
                title="Ocultar solo en celular"
                className="rounded px-1 hover:bg-stone-100"
              >
                <SiteIcon name="eye" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ol>
        {hidden.length > 0 && (
          <>
            <h3 className="mb-1 mt-3 text-xs font-semibold uppercase text-stone-400">Ocultos en celular</h3>
            <ul className="space-y-1" aria-label="Elementos ocultos en celular">
              {hidden.map((entry) => (
                <li
                  key={entry.object.id}
                  className="flex items-center gap-1 rounded-lg border border-dashed border-[var(--sit-line,#E4E4DF)] px-1.5 py-1 text-xs text-stone-400"
                >
                  <span className="min-w-0 flex-1 truncate">{label(entry.object)}</span>
                  <button
                    type="button"
                    onClick={() => setVisible(entry.object, true)}
                    aria-label={`Mostrar en celular: ${layerLabel(entry.object)}`}
                    title="Mostrar en celular"
                    className="rounded px-1 text-stone-600 hover:bg-stone-100"
                  >
                    <SiteIcon name="eyeOff" className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
    );
  }

  /**
   * Editor en el teléfono: la página en el orden del celular; tocar un texto,
   * foto o botón abre una hoja inferior para cambiar texto, foto, color o
   * enlace. Mover y redimensionar queda para la compu.
   */
  function phoneLayout() {
    const items = buildMobileStack(activeCanvas.objects).flatMap((group) =>
      group.kind === "overlay" ? [group.background, ...group.texts] : [group.object],
    );
    const editable = (obj: CanvasObject) => obj.type === "text" || obj.type === "image" || obj.type === "button";
    const editing = activeCanvas.objects.find((o) => o.id === phoneEditId) ?? null;
    return (
      <div className="flex h-full flex-col bg-[var(--sit-bg,#F7F7F5)]">
        <h1 className="sr-only">Editor del sitio web</h1>
        {pendingBanner}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--sit-line,#E4E4DF)] bg-white px-3">
          <Link
            href="/dashboard"
            onClick={leaveToPanel}
            aria-label="Volver al panel"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--sit-radius-btn,12px)] border border-[var(--sit-line,#E4E4DF)] bg-white px-2.5 text-sm font-bold text-[var(--sit-ink,#1C2624)] hover:bg-stone-100"
          >
            <SiteIcon name="arrowLeft" className="h-5 w-5" />
          </Link>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base leading-tight font-extrabold text-[var(--sit-ink,#1C2624)]">
              Sitio web
            </span>
            <span className="block truncate text-xs leading-tight text-[var(--sit-muted,#5C6663)]">
              {hotelName}
            </span>
          </span>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
              hasChanges ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {hasChanges ? "Sin publicar" : "Publicado"}
          </span>
          <span role="status" aria-live="polite" data-testid="save-status" className="max-w-[110px] truncate text-xs text-[var(--sit-muted,#5C6663)]">
            {autosaveLabel(saveStatus, nowTick)}
          </span>
          {brokenPublish !== null && (
            <div
              role="alertdialog"
              aria-label="Botones sin destino"
              className="fixed inset-x-4 bottom-20 z-50 rounded-[var(--sit-radius-card,18px)] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-2xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-amber-300" aria-hidden="true" />
              <p className="text-base font-extrabold">
                {brokenPublish === 1
                  ? "Hay 1 botón sin destino. ¿Publicar igual?"
                  : `Hay ${brokenPublish} botones sin destino. ¿Publicar igual?`}
              </p>
              <p className="mt-1 text-[13px] text-amber-800">
                Llevan a una página que ya no existe: en la web no hacen nada.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBrokenPublish(null);
                    setRailPanel("pages");
                  }}
                  className="min-h-11 flex-1 rounded-[var(--sit-radius-btn-lg,16px)] bg-[var(--sit-accent,#134E48)] px-3 text-sm font-bold text-white shadow-sm hover:bg-brand-700"
                >
                  Revisar vínculos
                </button>
                <button
                  type="button"
                  onClick={() => void handlePublish(true)}
                  className="min-h-11 flex-1 rounded-[var(--sit-radius-btn-lg,16px)] border border-[var(--sit-accent,#134E48)] bg-white px-3 text-sm font-bold text-[var(--sit-accent,#134E48)] hover:bg-[var(--sit-accent-soft,#E7EFED)]"
                >
                  Publicar igual
                </button>
              </div>
            </div>
          )}
        </header>
        <p
          role="note"
          className="mx-3 mt-3 rounded-[var(--sit-radius-btn-lg,16px)] border border-[var(--sit-line,#E4E4DF)] bg-[var(--sit-accent-soft,#E7EFED)] px-3 py-2.5 text-xs leading-relaxed text-[var(--sit-ink,#1C2624)]"
        >
          El diseño fino se hace en la compu. Desde el teléfono podés cambiar textos, fotos, colores y enlaces.
        </p>
        {isMulti && (
          <div className="px-3 pt-3">
            <select
              aria-label="Página que se edita"
              value={activePage}
              onChange={(e) => {
                switchPage(Number(e.target.value));
                setPhoneEditId(null);
              }}
              className="min-h-[var(--sit-control-h,44px)] w-full rounded-[var(--sit-radius-btn,12px)] border border-[var(--sit-line,#E4E4DF)] bg-white px-3 text-sm font-semibold outline-none focus:border-[var(--sit-accent,#134E48)]"
            >
              {pages.map((page, index) => (
                <option key={page.slug} value={index}>
                  {""}
                  {page.title}
                </option>
              ))}
            </select>
          </div>
        )}
        {message && <p className="bg-white px-3 py-2 text-xs text-stone-600">{message}</p>}
        <ul aria-label="Elementos de la página" className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {items.length === 0 && (
            <li className="rounded-[var(--sit-radius-card,18px)] border border-dashed border-[var(--sit-line,#E4E4DF)] bg-[var(--sit-surface,#FFFFFF)] p-6 text-center text-xs text-[var(--sit-muted,#5C6663)]">
              Esta página está vacía. Armala desde la compu.
            </li>
          )}
          {items.map((obj) =>
            editable(obj) ? (
              <li key={obj.id}>
                <button
                  type="button"
                  onClick={() => setPhoneEditId(obj.id)}
                  aria-label={`Editar ${layerLabel(obj)}`}
                  style={
                    obj.type === "text" &&
                    textColorIsLight(obj.color ?? draft.theme.text)
                      ? { backgroundColor: "#16181D" }
                      : undefined
                  }
                  className="block w-full overflow-hidden rounded-[var(--sit-radius-card,18px)] border border-[var(--sit-line,#E4E4DF)] bg-[var(--sit-surface,#FFFFFF)] p-4 text-left shadow-sm active:bg-stone-50"
                >
                  {obj.type === "text" && (
                    <span
                      className="block whitespace-pre-line"
                      style={{
                        color: obj.color ?? draft.theme.text,
                        fontWeight: obj.bold ? 700 : 400,
                        fontSize: Math.max(13, Math.min(26, (obj.fontSize ?? 18) * 0.6)),
                        fontFamily: obj.fontFamily,
                        textAlign: obj.align ?? "left",
                      }}
                    >
                      {obj.text || "Texto vacío"}
                    </span>
                  )}
                  {obj.type === "image" &&
                    (obj.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={obj.url} alt={obj.alt ?? ""} className="h-36 w-full rounded-lg object-cover" />
                    ) : (
                      <span className="block text-xs text-stone-400">Imagen sin foto</span>
                    ))}
                  {obj.type === "button" && (
                    <span
                      className="inline-block rounded-lg px-4 py-2 text-sm font-medium"
                      style={buttonPreviewStyle(obj, draft.theme.primary)}
                    >
                      {obj.label?.trim() || "Reservar"}
                    </span>
                  )}
                </button>
              </li>
            ) : (
              <li
                key={obj.id}
                className="rounded-xl border border-dashed border-stone-300 px-3 py-2 text-xs text-stone-400"
              >
                <SiteIcon name={layerIcon(obj)} className="mr-1 inline h-4 w-4 align-[-3px]" />{" "}
                {layerLabel(obj)} · se edita en la compu
              </li>
            ),
          )}
        </ul>

        {editing && (
          <div className="fixed inset-0 z-50 flex items-end bg-stone-900/40" onClick={() => setPhoneEditId(null)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Editar ${layerLabel(editing)}`}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85dvh] w-full space-y-3 overflow-y-auto rounded-t-[var(--sit-radius-card,18px)] bg-white p-4 shadow-2xl"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-stone-300" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-extrabold text-[var(--sit-ink,#1C2624)]">
                  {editing.type === "text" ? "Texto" : editing.type === "image" ? "Foto" : "Botón"}
                </h2>
                <button
                  type="button"
                  aria-label="Cerrar"
                  onClick={() => setPhoneEditId(null)}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--sit-radius-btn,12px)] border border-[var(--sit-line,#E4E4DF)] bg-white text-lg font-bold text-[var(--sit-ink,#1C2624)]"
                >
                  ×
                </button>
              </div>
              {editing.type === "text" && (
                <>
                  <textarea
                    aria-label="Texto"
                    value={editing.text ?? ""}
                    onChange={(e) => updateObject(editing.id, { text: e.target.value })}
                    rows={4}
                    className={`${inputClass} text-sm`}
                  />
                  <ThemeColorPicker
                    label="Color del texto"
                    value={editing.color ?? draft.theme.text}
                    theme={draft.theme}
                    onChange={(v) => updateObject(editing.id, { color: v })}
                  />
                </>
              )}
              {editing.type === "image" && (
                <>
                  {editing.url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={editing.url} alt="" className="h-40 w-full rounded-lg object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => phoneFileRef.current?.click()}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium"
                  >
                    Cambiar foto
                  </button>
                  <input
                    ref={phoneFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      const url = await uploadFile(file);
                      if (url) updateObject(editing.id, { url });
                    }}
                  />
                  <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                    Descripción (obligatoria para publicar)
                    <input
                      value={editing.alt ?? ""}
                      onChange={(e) => updateObject(editing.id, { alt: e.target.value })}
                      className={`${inputClass} text-sm`}
                    />
                  </label>
                </>
              )}
              {editing.type === "button" && (
                <>
                  <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                    Texto del botón
                    <input
                      value={editing.label ?? ""}
                      placeholder="Reservar"
                      onChange={(e) => updateObject(editing.id, { label: e.target.value })}
                      className={`${inputClass} text-sm`}
                    />
                  </label>
                  <ThemeColorPicker
                    label="Color del botón"
                    value={editing.fill && editing.fill !== "none" ? editing.fill : draft.theme.primary}
                    theme={draft.theme}
                    onChange={(v) => updateObject(editing.id, { fill: v })}
                  />
                </>
              )}
              <div>
                <p className="mb-1 text-xs font-medium text-stone-500">
                  {editing.type === "button" ? "Al tocarlo…" : "Enlace"}
                </p>
                <LinkEditor
                  link={editing.type === "button" ? selectedLinkValue(editing) : editing.link}
                  isButton={editing.type === "button"}
                  pages={pages}
                  onChange={(link) => setObjectLink(editing.id, link)}
                />
              </div>
              <button
                type="button"
                onClick={() => setPhoneEditId(null)}
                className="min-h-[var(--sit-primary-h,56px)] w-full rounded-[var(--sit-radius-btn-lg,16px)] bg-[var(--sit-accent,#134E48)] px-3 text-base font-bold text-white shadow-sm"
              >
                Listo
              </button>
            </div>
          </div>
        )}

        <div className="shrink-0 border-t border-[var(--sit-line,#E4E4DF)] bg-white p-3 print:hidden">
          <button
            type="button"
            onClick={() => handlePublish()}
            disabled={saving || !hasChanges}
            className="min-h-[var(--sit-primary-h,56px)] w-full rounded-[var(--sit-radius-btn-lg,16px)] bg-[var(--sit-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm disabled:opacity-50"
          >
            {saving ? (canDirectPublish ? "Publicando…" : "Proponiendo…") : canDirectPublish ? "Publicar" : "Proponer publicación"}
          </button>
        </div>
      </div>
    );
  }

  /** Primer arranque: arma el sitio con la plantilla (o en blanco) y los datos del hotel. */
  function finishStart() {
    const template = SITE_TEMPLATES.find((tpl) => tpl.id === startTemplate) ?? null;
    // El arranque no puede borrar un estilo de pantallas ya elegido (Etapa 1).
    const content = preserveGuestScreens(
      buildStartContent({
        template,
        siteType: startSiteType,
        data: startData,
        logoUrl: startLogo,
        newId: newObjectId,
      }),
      draftRef.current,
    );
    applyDraft(content, false);
    setActivePage(0);
    setEditorMode("edit");
    setSelectedIds([]);
    setStartStep(null);
    setMessage(
      template
        ? `Listo: tu sitio arrancó con «${template.name}». Se guarda solo; publicalo cuando quieras.`
        : "Listo: arrancaste en blanco. Sumá secciones desde «Agregar».",
    );
  }

  /** Agrega una sección lista al final de la página o en `atY` (px del lienzo). */
  function addSection(kind: SectionKind, atY?: number) {
    if (!canvasMounted) {
      setEditorMode("edit");
      setViewMode("desktop");
      setMessage("Volvé a tocar la sección para agregarla a la página.");
      return;
    }
    const built = buildSection(kind, draftRef.current.theme, activeCanvas.width, hotelData, newObjectId);
    const next = insertSection(activeCanvas, built, atY);
    applyDraft(commitActive({ height: next.height, objects: next.objects }), false);
    setSelectedIds(built.objects.map((o) => o.id));
    const label = SECTION_KINDS.find((k) => k.id === kind)?.label ?? "Sección";
    setMessage(`Sección «${label}» agregada. Deshacela con Ctrl+Z si no te convence.`);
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
    // Aplicar una plantilla reemplaza lienzo/tema, nunca el estilo de las
    // pantallas del huésped ya elegido (Etapa 1).
    applyDraft(
      preserveGuestScreens(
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
        d,
      ),
      false,
    );
    setSelectedIds([]);
    setTemplatesOpen(false);
    setMessage(`Plantilla "${tpl.name}" aplicada. Guardá el borrador para conservarla.`);
  }

  /** Guarda el borrador actual como plantilla propia del hotel (M10, máx. 3). */
  async function saveOwnTemplate() {
    if (savingTemplate) return;
    const name = newTemplateName.trim();
    if (name.length < 2 || name.length > 80) {
      setMessage("Poné un nombre de 2 a 80 caracteres para tu plantilla.");
      return;
    }
    setSavingTemplate(true);
    const content = draftRef.current;
    try {
      const result = await createSavedTemplate({ hotelId, name, content });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setSavedTemplates((prev) =>
        [{ id: result.id, name, content: JSON.parse(JSON.stringify(content)) as WebsiteContent, created_at: new Date().toISOString() }, ...prev].slice(0, 3),
      );
      setNewTemplateName("");
      setMessage(`Plantilla «${name}» guardada.`);
    } catch {
      setMessage("No se pudo guardar la plantilla. Intentá de nuevo.");
    } finally {
      setSavingTemplate(false);
    }
  }

  /** Restaura una plantilla propia sobre el borrador (con copia de deshacer; no publica). */
  function restoreSavedTemplate(tpl: SavedWebsiteTemplate) {
    applyDraft(JSON.parse(JSON.stringify(tpl.content)) as WebsiteContent, false);
    setActivePage(0);
    setSelectedIds([]);
    setRestoreConfirmId(null);
    setTemplatesOpen(false);
    setMessage(
      `Plantilla "${tpl.name}" restaurada en el borrador. Deshacela con Ctrl+Z si no era lo que querías; no se publicó nada.`,
    );
  }

  /** Borra una plantilla propia guardada (no afecta al borrador actual). */
  async function removeSavedTemplate(tpl: SavedWebsiteTemplate) {
    try {
      const result = await deleteSavedTemplate({ hotelId, templateId: tpl.id });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
    } catch {
      setMessage("No se pudo borrar la plantilla. Intentá de nuevo.");
      return;
    }
    setSavedTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
    setDeleteConfirmId(null);
    setMessage(`Plantilla «${tpl.name}» borrada.`);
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

  /**
   * Borra una página. Con `retargetToHome`, los botones de otras páginas que
   * llevaban a ella pasan a la de inicio (la primera que queda), en el mismo
   * paso de deshacer (A6).
   */
  function removePage(index: number, retargetToHome = false) {
    const original = draftRef.current;
    const list = original.pages ?? [];
    if (list.length <= 1) return;
    const removed = list[index];
    const remaining = list.filter((_, i) => i !== index);
    const d =
      retargetToHome && removed
        ? retargetPageLinks(original, removed.slug, remaining[0].slug)
        : original;
    const pages = (d.pages ?? list).filter((_, i) => i !== index);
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

  /** Vínculo creado arrastrando en la vista general (un paso de deshacer). */
  function linkObjectToPage(fromSlug: string, objectId: string, toSlug: string) {
    const d = draftRef.current;
    const next = setPageLink(d, fromSlug, objectId, toSlug);
    if (next === d) return;
    applyDraft(next, false);
    const title = (d.pages ?? []).find((p) => p.slug === toSlug)?.title ?? toSlug;
    setMessage(`Vínculo creado: el botón lleva a «${title}». Ctrl + Z lo deshace.`);
  }

  /** Lleva a editar un objeto de una página (aviso «Ir al botón»). */
  function goToObject(slug: string, objectId: string) {
    const index = (draftRef.current.pages ?? []).findIndex((p) => p.slug === slug);
    if (index < 0) return;
    switchPage(index);
    setEditorMode("edit");
    setViewMode("desktop");
    setSelectedIds([objectId]);
  }

  async function handlePublish(force = false) {
    // Toda foto necesita descripción antes de publicar: se lleva al usuario a la primera.
    const missingAlt = imagesMissingAlt(draftRef.current);
    if (missingAlt.length > 0) {
      const first = missingAlt[0];
      switchPage(first.pageIndex);
      setEditorMode("edit");
      setViewMode("desktop");
      setSelectedIds([first.id]);
      setPhoneEditId(first.id);
      setMessage(missingAltMessage(missingAlt.length));
      // En un carrusel, se enfoca la descripción de la foto que falta.
      if (first.imageIndex !== undefined) {
        const fieldId = `carrusel-${first.id}-alt-${first.imageIndex}`;
        window.setTimeout(() => document.getElementById(fieldId)?.focus(), 150);
      }
      return;
    }
    // Botones que llevan a páginas que ya no existen: se avisa, pero se puede publicar igual.
    const broken = brokenLinks(draftRef.current).length;
    if (broken > 0 && !force) {
      setBrokenPublish(broken);
      return;
    }
    setBrokenPublish(null);
    setSaving(true);
    setMessage("");
    // Lo pendiente del guardado automático se guarda primero (nunca queda uno viejo después).
    await autosaveRef.current?.flush().catch(() => undefined);
    const result = await saveAndPublish(hotelId, draftRef.current);
    setSaving(false);
    if (result.ok) {
      setHasChanges(false);
      setMessage(
        result.proposed
          ? "Propuesta enviada: un administrador debe aprobarla para que se vea en la web."
          : sitePublished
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

  /** Estilo del sitio: colores del tema, tipografía y combinaciones (riel «Estilo» y lienzo sin selección). */
  function siteStyleSection() {
    return (
                <section>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase text-stone-500">Estilo del sitio</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <ColorField label="Principal" value={draft.theme.primary} onChange={(v) => setTheme({ primary: v })} />
                    <ColorField label="Acento" value={draft.theme.accent} onChange={(v) => setTheme({ accent: v })} />
                    <ColorField label="Texto" value={draft.theme.text} onChange={(v) => setTheme({ text: v })} />
                  </div>
                  <label className="mt-2 flex flex-col gap-0.5 text-xs font-medium text-stone-500">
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

                  <label className="mt-3 flex items-start gap-2 text-xs font-medium text-stone-600">
                    <input
                      type="checkbox"
                      checked={siteHeaderEnabled(draft)}
                      onChange={(e) =>
                        applyDraft({ ...draftRef.current, showHeader: e.target.checked }, false)
                      }
                      className="mt-0.5 h-4 w-4 shrink-0 accent-brand-800"
                    />
                    <span>
                      Mostrar el encabezado del sitio
                      <span className="mt-0.5 block font-normal leading-snug text-stone-400">
                        Con el encabezado apagado, tus páginas no muestran el nombre del hotel, el
                        menú, el selector de idioma ni el botón Reservar de arriba: podés armar los
                        tuyos con botones. Las páginas del sistema (reservar, agenda, privacidad,
                        check-in y Mi estadía) lo mantienen siempre.
                      </span>
                    </span>
                  </label>

                  <div className="mt-3">
                    <p className="text-xs font-medium text-stone-500">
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
                          className="rounded-lg border border-stone-300 px-2 py-1 text-xs font-medium hover:bg-stone-100"
                          style={{ fontFamily: combo.title }}
                        >
                          {combo.label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-stone-500">
                      Aplica título + texto de una vez en esta página.
                    </p>
                  </div>
                </section>
    );
  }

  const railItems: Array<{ id: RailPanel; icon: SiteIconName; label: string }> = [
    { id: "add", icon: "plus", label: "Agregar" },
    { id: "layers", icon: "layers", label: "Capas" },
    { id: "pages", icon: "pages", label: "Páginas" },
    { id: "style", icon: "style", label: "Estilo" },
    ...(aiEnabled ? [{ id: "assistant" as const, icon: "sparkles" as SiteIconName, label: "Asistente" }] : []),
  ];
  const canvasMounted = !boardMode && viewMode === "desktop";

  /** Ejecuta una acción del lienzo; si no está a la vista, primero vuelve a «Editar». */
  function withCanvas(action: (c: CanvasController) => void) {
    if (!canvasMounted) {
      setEditorMode("edit");
      setViewMode("desktop");
      setMessage("Volvé a tocar el elemento para agregarlo a la página.");
      return;
    }
    if (canvasRef.current) action(canvasRef.current);
  }

  const topButton =
    "h-8 rounded-lg px-2 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-30";

  const pendingBanner = pendingInfo ? (
    <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
      {pendingInfo.isMine ? (
        <span>
          Tu propuesta de publicación del {formatSavedDate(pendingInfo.at)} quedó enviada: un
          administrador debe aprobarla para que se vea en la web.
        </span>
      ) : (
        <span>
          Hay una propuesta de publicación de {pendingInfo.byName ?? "otra persona"} (
          {formatSavedDate(pendingInfo.at)}) esperando aprobación.
        </span>
      )}
      {canApprove && (
        <span className="mt-2 flex flex-wrap items-center gap-2">
          <input
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Motivo si rechazás"
            maxLength={200}
            className="min-h-11 min-w-52 flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-800"
          />
          <ConfirmButton
            label="Aprobar publicación"
            question="¿Publicar la propuesta en la web? Lo publicado hoy se reemplaza."
            confirmLabel="Sí, aprobar y publicar"
            look="button"
            onConfirm={() => {
              void (async () => {
                const result = await approveWebsitePublication(hotelId);
                setMessage(
                  result.ok
                    ? "Propuesta aprobada: ya está publicada en la web."
                    : (result.error ?? "Error."),
                );
                if (result.ok) router.refresh();
              })();
            }}
          />
          <ConfirmButton
            label="Rechazar"
            question="¿Rechazar la propuesta? El borrador queda guardado, pero nada se publica."
            confirmLabel="Sí, rechazar"
            look="button"
            onConfirm={() => {
              void (async () => {
                const result = await rejectWebsitePublication(hotelId, rejectReason);
                setMessage(
                  result.ok
                    ? "Propuesta rechazada: nada se publicó."
                    : (result.error ?? "Error."),
                );
                if (result.ok) {
                  setRejectReason("");
                  router.refresh();
                }
              })();
            }}
          />
        </span>
      )}
    </div>
  ) : null;

  if (isPhone) return phoneLayout();

  return (
    <div className="flex h-full flex-col bg-white">
      <h1 className="sr-only">Editor del sitio web</h1>
      {pendingBanner}
      {/* Barra superior (56 px) */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--sit-line,#E4E4DF)] bg-white px-3">
        <Link
          href="/dashboard"
          onClick={leaveToPanel}
          className="inline-flex h-8 items-center rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
        >
          <SiteIcon name="arrowLeft" className="mr-1 h-4 w-4" />
          Panel
        </Link>
        <span className="flex min-w-0 items-center gap-2 border-l border-[var(--sit-line,#E4E4DF)] pl-3">
          <BrandLogo size="sm" showText={false} />
          <span className="max-w-[180px] truncate text-sm font-semibold text-stone-800">{hotelName}</span>
          <span
            role="status"
            aria-live="polite"
            data-testid="save-status"
            className={`max-w-[220px] truncate text-xs ${
              saveStatus.kind === "offline" || saveStatus.kind === "error" ? "text-red-700" : "text-stone-500"
            }`}
          >
            {autosaveLabel(saveStatus, nowTick)}
          </span>
        </span>

        {isMulti && (
          <div className="ml-2 flex items-center gap-1.5">
            <select
              aria-label="Página que se edita"
              value={activePage}
              onChange={(e) => switchPage(Number(e.target.value))}
              className="h-8 max-w-[180px] rounded-lg border border-stone-300 bg-white px-2 text-xs outline-none focus:border-brand-800"
            >
              {pages.map((page, index) => (
                <option key={page.slug} value={index}>
                  {""}
                  {page.title}
                </option>
              ))}
            </select>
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
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    editorMode === value ? "bg-[var(--sit-accent,#134E48)] text-white" : "text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="ml-2 flex items-center border-l border-[var(--sit-line,#E4E4DF)] pl-2">
          <button
            type="button"
            onClick={undo}
            disabled={!historyState.canUndo}
            aria-label="Deshacer"
            title="Deshacer (Ctrl+Z)"
            className={topButton}
          >
            <SiteIcon name="undo" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!historyState.canRedo}
            aria-label="Rehacer"
            title="Rehacer (Ctrl+Shift+Z)"
            className={topButton}
          >
            <SiteIcon name="redo" className="h-5 w-5" />
          </button>
        </div>

        <div className="flex rounded-lg border border-stone-300 bg-white p-0.5" role="group" aria-label="Escritorio o celular">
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
              title={value === "mobile" ? "Ver la pila celular dentro del editor" : "Volver al lienzo de escritorio"}
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                viewMode === value ? "bg-[var(--sit-accent,#134E48)] text-white" : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              hasChanges ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {hasChanges ? "Sin publicar" : "Publicado"}
          </span>
          <div className="relative" data-menu-root>
            <button
              type="button"
              onClick={openHelp}
              aria-label="Ayuda del editor"
              aria-expanded={showHelp}
              className="relative h-8 w-8 rounded-full border border-stone-300 text-xs font-semibold text-stone-600 hover:bg-stone-100"
            >
              ?
              {helpUnseen && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent-600" aria-hidden="true" />
              )}
            </button>
            {showHelp && (
              <div className="absolute right-0 top-10 z-50 w-72 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-sky-900 shadow-lg">
                <p>
                  Arrastrá para mover y tirá de los puntos para cambiar el tamaño. Seleccioná varios
                  objetos arrastrando un recuadro sobre el fondo; Mayús suma o quita. Espacio +
                  arrastrar (o la Mano, H) mueve el lienzo; Ctrl + rueda hace zoom.
                </p>
                <p className="mt-1.5">
                  El borrador se guarda solo; «Publicar» lo pasa a la web.
                </p>
                <button
                  type="button"
                  onClick={() => setShowHelp(false)}
                  className="mt-2 rounded border border-sky-300 px-2 py-0.5 hover:bg-sky-100"
                >
                  Entendido
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={openPreview}
            title="Abrir una pestaña con la vista previa del borrador"
            className="h-8 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium hover:bg-stone-100"
          >
            Vista previa
          </button>
          <button
            type="button"
            onClick={() => handlePublish()}
            disabled={saving || !hasChanges}
            className="h-8 rounded-full bg-[var(--sit-accent,#134E48)] px-4 text-xs font-bold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-50"
          >
            {saving ? (canDirectPublish ? "Publicando…" : "Proponiendo…") : canDirectPublish ? "Publicar" : "Proponer publicación"}
          </button>
          {brokenPublish !== null && (
            <div
              role="alertdialog"
              aria-label="Botones sin destino"
              className="fixed right-4 top-14 z-50 w-72 rounded-[var(--sit-radius-card,18px)] border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 shadow-lg"
            >
              <p className="font-medium">
                {brokenPublish === 1
                  ? "Hay 1 botón sin destino. ¿Publicar igual?"
                  : `Hay ${brokenPublish} botones sin destino. ¿Publicar igual?`}
              </p>
              <p className="mt-1 text-xs text-amber-800">
                Llevan a una página que ya no existe: en la web no hacen nada.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handlePublish(true)}
                  className="rounded-lg bg-brand-800 px-2.5 py-1 font-semibold text-white hover:bg-brand-700"
                >
                  Publicar igual
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBrokenPublish(null);
                    setRailPanel("pages");
                  }}
                  className="rounded-lg border border-amber-300 px-2.5 py-1 hover:bg-amber-100"
                >
                  Revisar vínculos
                </button>
              </div>
            </div>
          )}
          <div className="relative" data-menu-root>
            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              aria-label="Más opciones del sitio"
              className="h-8 w-8 rounded-lg border border-stone-300 text-sm hover:bg-stone-100"
            >
              ⋯
            </button>
            {moreMenuOpen && (
              <div role="menu" className="absolute right-0 top-9 z-50 w-56 rounded-lg border border-[var(--sit-line,#E4E4DF)] bg-white p-1 text-xs shadow-lg">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setTemplatesOpen(true);
                  }}
                  className="block w-full rounded px-2 py-1.5 text-left hover:bg-stone-100"
                >
                  Plantillas…
                </button>
                {sitePublished && siteSlug ? (
                  <a
                    role="menuitem"
                    href={`/h/${siteSlug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMoreMenuOpen(false)}
                    className="block w-full rounded px-2 py-1.5 text-left hover:bg-stone-100"
                  >
                    Ir a la web{" "}
                    <SiteIcon name="arrowUpRight" className="inline h-4 w-4 align-[-3px]" />
                  </a>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  disabled={saving}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleToggleSite();
                  }}
                  className="block w-full rounded px-2 py-1.5 text-left hover:bg-stone-100 disabled:opacity-50"
                >
                  {sitePublished ? "Despublicar el sitio" : "Publicar el sitio (hacerlo visible)"}
                </button>
                <p className="px-2 pb-1 pt-1.5 text-xs text-stone-400">
                  {sitePublished ? "El sitio está visible en la web." : "El sitio está oculto."}
                </p>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Riel izquierdo (88 px) */}
        <nav aria-label="Paneles del editor" className="flex w-[88px] shrink-0 flex-col items-center gap-1 border-r border-[var(--sit-line,#E6E8EE)] bg-white py-2">
          {railItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRailPanel((current) => (current === item.id ? null : item.id))}
              aria-pressed={railPanel === item.id}
              title={item.label}
              className={`flex w-[72px] flex-col items-center gap-1 rounded-[var(--sit-radius-btn,12px)] py-2 text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                railPanel === item.id
                  ? "bg-[var(--sit-accent-soft,#E7EFED)] text-[var(--sit-accent,#134E48)]"
                  : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              <SiteIcon name={item.icon} className="h-6 w-6" />
              {item.label}
            </button>
          ))}
        </nav>

        {/* Panel del riel (272 px) */}
        {railPanel && (
          <aside
            aria-label={railItems.find((item) => item.id === railPanel)?.label}
            className="absolute inset-y-0 left-[88px] z-30 flex w-[300px] max-w-[80vw] shrink-0 flex-col overflow-y-auto border-r border-[var(--sit-line,#E6E8EE)] bg-white shadow-xl min-[1280px]:static min-[1280px]:shadow-none"
          >
            <div className="flex items-center justify-between px-5 pt-3">
              <span className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
                {railItems.find((item) => item.id === railPanel)?.label}
              </span>
              <button
                type="button"
                onClick={() => setRailPanel(null)}
                aria-label="Cerrar panel"
                className="grid h-11 w-11 place-items-center rounded-lg text-stone-600 outline-none hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                <SiteIcon name="close" className="h-5 w-5" />
              </button>
            </div>
            {railPanel === "add" && (
              <div className="space-y-5 p-5">
                {(
                  [
                    {
                      titulo: "Contenido",
                      items: [
                        ["text", "Texto", "Clic o arrastrá en el lienzo para ubicarlo", (c: CanvasController) => c.setTool("text")],
                        ["image", "Imagen", "Elegí un archivo de tu compu", (c: CanvasController) => c.pickImage()],
                        ["button", "Botón", "Reservar, WhatsApp, llamar o enlace", (c: CanvasController) => c.addButton()],
                        ["carousel", "Carrusel", "Varias fotos que pasan solas", (c: CanvasController) => c.addCarousel()],
                        ["video", "Video", "Un video de YouTube o Vimeo", (c: CanvasController) => c.addVideo()],
                        ["rect", "Forma", "Clic o arrastrá en el lienzo para dibujarla", (c: CanvasController) => c.setTool("shape")],
                        ["pen", "Vector / SVG", "Un dibujo vectorial (.svg)", (c: CanvasController) => c.pickVector()],
                      ],
                    },
                    {
                      titulo: "Para reservar",
                      items: [
                        ["calendar", "Reserva", "Disponibilidad y formulario de reserva", (c: CanvasController) => c.addBooking()],
                      ],
                    },
                  ] as Array<{
                    titulo: string;
                    items: Array<[SiteIconName, string, string, (c: CanvasController) => void]>;
                  }>
                ).map((grupo) => (
                  <div key={grupo.titulo}>
                    <h3 className="mb-2 text-xs font-semibold tracking-wider text-stone-500 uppercase">
                      {grupo.titulo}
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {grupo.items.map(([icon, label, hint, action]) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => withCanvas(action)}
                          title={hint}
                          aria-label={label}
                          className="flex min-h-11 flex-col items-center gap-1.5 rounded-[14px] border border-[var(--sit-line,#E6E8EE)] bg-white px-2 py-3 text-center outline-none hover:border-brand-600 hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                        >
                          <span className="text-[var(--sit-accent,#134E48)]" aria-hidden="true">
                            <SiteIcon name={icon} className="h-7 w-7" />
                          </span>
                          <span className="text-xs font-semibold text-stone-800">{label}</span>
                          <span className="text-xs leading-snug text-stone-500">{hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <div>
                  <h3 className="mb-1 text-xs font-semibold tracking-wider text-stone-500 uppercase">
                    Tu hotel
                  </h3>
                  <p className="mb-2 text-xs leading-snug text-stone-500">
                    Secciones listas: tocá para sumarla al final, o arrastrala al lugar del lienzo donde la quieras.
                  </p>
                  <div className="grid grid-cols-2 gap-2" role="list" aria-label="Secciones listas">
                    {SECTION_KINDS.map((kind) => (
                      <button
                        key={kind.id}
                        type="button"
                        role="listitem"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(SECTION_DRAG_TYPE, kind.id);
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onClick={() => addSection(kind.id)}
                        aria-label={`Agregar sección ${kind.label}`}
                        className="flex min-h-11 flex-col items-center gap-1.5 rounded-[14px] border border-[var(--sit-line,#E6E8EE)] bg-white px-2 py-3 text-center outline-none hover:border-brand-600 hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                      >
                        <span className="text-[var(--sit-accent,#134E48)]" aria-hidden="true">
                          <SiteIcon name="layers" className="h-6 w-6" />
                        </span>
                        <span className="block text-xs font-semibold text-stone-800">{kind.label}</span>
                        <span className="block text-xs leading-snug text-stone-500">{kind.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {railPanel === "layers" && (
              <div className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                <LayersPanel
                  objects={activeCanvas.objects}
                  selectedIds={selectedIds}
                  canvasSelected={selectedIds.length === 0}
                  onSelectCanvas={() => setSelectedIds([])}
                  onToggleSelect={toggleLayerSelect}
                  onToggleLock={toggleLock}
                  onSetHidden={setObjectsHidden}
                  onRename={renameLayerObject}
                  onReorder={reorderLayers}
                />
              </div>
              </div>
            )}

            {railPanel === "pages" && (
              <div className="flex flex-col">
                <div className="space-y-1.5 border-b border-[var(--sit-line,#E4E4DF)] p-3">
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase text-stone-500">
                    Tipo de sitio
                    <select
                      aria-label="Tipo de sitio"
                      value={isMulti ? "multi" : "single"}
                      onChange={(e) => setSiteType(e.target.value as SiteType)}
                      className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-normal normal-case text-stone-800 outline-none focus:border-brand-800"
                    >
                      <option value="single">Una página (scroll)</option>
                      <option value="multi">Varias páginas (con menú)</option>
                    </select>
                  </label>
                  <p className="text-xs text-stone-400">
                    {isMulti
                      ? "La primera página es el inicio. El orden del menú se edita abajo."
                      : "Un sitio de una sola página que se recorre hacia abajo."}
                  </p>
                  {!isMulti && (
                    <button
                      type="button"
                      onClick={() => setSiteType("multi")}
                      title="Pasar a un sitio con varias páginas y menú"
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-stone-100"
                    >
                      Convertir en varias páginas
                    </button>
                  )}
                </div>
                {isMulti && (
                  <PagesPanel
                    pages={pages}
                    activeIndex={activePage}
                    nav={draft.nav}
                    onSwitch={(index) => {
                      switchPage(index);
                      setGuestScreen(null);
                      setGuestPart(null);
                    }}
                    onAdd={addPage}
                    onDuplicate={duplicatePage}
                    onRename={renamePage}
                    onReorder={movePage}
                    onRemove={removePage}
                    onChangeNav={setNav}
                    outgoing={outgoingLinkCounts(draft)}
                    incomingCount={(slug) => incomingLinks(draft, slug).length}
                    issues={[
                      ...brokenLinks(draft).map((link) => {
                        const from = pages.find((p) => p.slug === link.fromSlug);
                        const obj = from?.canvas.objects.find((o) => o.id === link.objectId);
                        return {
                          key: `roto:${link.fromSlug}:${link.objectId}`,
                          text: `«${obj ? layerLabel(obj) : "Objeto"}» en «${from?.title ?? link.fromSlug}» lleva a «${link.toSlug}», que ya no existe.`,
                          action: "Ir al botón",
                          onAction: () => goToObject(link.fromSlug, link.objectId),
                        };
                      }),
                      ...unreachablePages(draft).map((slug) => {
                        const index = pages.findIndex((p) => p.slug === slug);
                        return {
                          key: `suelta:${slug}`,
                          text: `«${pages[index]?.title ?? slug}» no está en el menú y ningún botón lleva a ella.`,
                          action: "Ver la página",
                          onAction: () => openPage(index),
                        };
                      }),
                    ]}
                  />
                )}
                <GuestScreensRail
                  content={draft}
                  activeScreen={guestScreen}
                  selectedPart={guestPart}
                  onSelectScreen={(next) => {
                    setGuestScreen(next);
                    setGuestPart(null);
                  }}
                  onSelectPart={setGuestPart}
                  onChangeContent={(next) => applyDraft(next, false)}
                  onChooseStyle={() => setTemplatesOpen(true)}
                />
              </div>
            )}

            {railPanel === "style" && (
              <div className="space-y-4 p-5">
              {siteStyleSection()}
                <section className="border-t border-[var(--sit-line,#E4E4DF)] pt-3">
                  <button
                    type="button"
                    onClick={() => setTemplatesOpen(true)}
                    className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-medium hover:bg-stone-100"
                  >
                    Elegir una plantilla
                  </button>
                </section>
              </div>
            )}

            {railPanel === "assistant" && aiEnabled && (
              <AssistantPanel
                hotelId={hotelId}
                content={draft}
                selected={selected}
                aiMode={aiMode}
                onApply={(next) => {
                  // El asistente trabaja sobre `canvas` (espejo de la página activa):
                  // en sitios de varias páginas hay que volcarlo a esa página.
                  const synced =
                    next.siteType === "multi" && next.pages?.length
                      ? {
                          ...next,
                          pages: next.pages.map((page, index) =>
                            index === activePage ? { ...page, canvas: next.canvas } : page,
                          ),
                        }
                      : next;
                  applyDraft(synced, false);
                  setMessage(
                    "Propuesta del asistente aplicada. Deshacela con Ctrl+Z si no te convence.",
                  );
                }}
              />
            )}
          </aside>
        )}

        {/* Lienzo (centro) */}
        <main
          className="relative flex min-w-0 flex-1 flex-col gap-2 bg-[#EEF0F5] p-3"
          onDragOver={(e) => {
            if (canvasMounted && e.dataTransfer.types.includes(SECTION_DRAG_TYPE)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
            }
          }}
          onDrop={(e) => {
            const kind = e.dataTransfer.getData(SECTION_DRAG_TYPE) as SectionKind;
            if (!kind || !SECTION_KINDS.some((k) => k.id === kind)) return;
            e.preventDefault();
            const point = canvasRef.current?.clientToCanvas(e.clientX, e.clientY);
            addSection(kind, point ? point.y : undefined);
          }}
        >
          {guestScreen ? (
            <GuestScreenPreview
              screen={guestScreen}
              content={draft}
              hotelId={hotelId}
              viewMode={viewMode}
              selectedPart={guestPart}
              onSelectPart={setGuestPart}
            />
          ) : boardMode ? (
            <PagesBoard
              pages={pages}
              activeIndex={activePage}
              sitePath={`/h/${siteSlug}`}
              onSelect={switchPage}
              onOpen={openPage}
              onMovePage={movePageFrame}
              links={pageLinks(draft)}
              onLinkObject={linkObjectToPage}
            />
          ) : viewMode === "mobile" ? (
            <div className="flex min-h-0 flex-1 gap-4 overflow-hidden">
              <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto py-2">
                <div className="mb-2 flex items-center gap-2 text-xs text-stone-500">
                  <span>Vista celular de «{pages[activePage]?.title}»</span>
                  <button
                    type="button"
                    onClick={() => setViewMode("desktop")}
                    className="rounded border border-stone-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-stone-100"
                  >
                    Volver a editar
                  </button>
                </div>
                <div
                  data-testid="mobile-preview"
                  className="w-[390px] max-w-full overflow-hidden rounded-[2rem] border-[10px] border-stone-900 bg-white shadow-2xl"
                >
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
              {mobileOrderPanel()}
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
              controllerRef={canvasRef}
              onScaleChange={setCanvasScale}
              renderSelectionToolbar={selectionToolbarContent}
              primaryColor={draft.theme.primary}
              leftInset={leftInset}
              onGestureStart={() => {
                gestureSeq.current += 1;
                gestureRef.current = `gesture:${gestureSeq.current}`;
              }}
              onGestureEnd={() => {
                gestureRef.current = null;
              }}
            />
          )}
          {multiSelected && !guestScreen && (
            <AlignBar
              alignMode={alignMode}
              onAlignMode={setAlignMode}
              movables={alignMovables}
              keyId={alignKey?.id ?? null}
              onReferenceChange={setReferenceId}
              onAlignTo={alignTo}
              onAlignBetween={alignBetween}
              onDistribute={distribute}
              onBringFront={() => {
                const next = bringToFront(activeCanvas.objects, selectedIds);
                if (next !== activeCanvas.objects) applyDraft(commitActive({ objects: next }), false);
              }}
              onSendBack={() => {
                const next = sendToBack(activeCanvas.objects, selectedIds);
                if (next !== activeCanvas.objects) applyDraft(commitActive({ objects: next }), false);
              }}
              onToggleLock={() =>
                toggleLock(
                  selectedIds,
                  !activeCanvas.objects
                    .filter((o) => selectedIds.includes(o.id))
                    .every((o) => o.locked),
                )
              }
              lockLabel={
                activeCanvas.objects
                  .filter((o) => selectedIds.includes(o.id))
                  .every((o) => o.locked)
                  ? "Desbloquear selección"
                  : "Bloquear selección"
              }
              onDuplicate={duplicateSelected}
              onDelete={removeSelected}
              onGroup={groupSelected}
              onUngroup={ungroupSelected}
              canGroup={selectedIds.length >= 2}
              canUngroup={activeCanvas.objects.some((o) => selectedIds.includes(o.id) && o.groupId)}
              leftInset={leftInset}
            />
          )}
          {!guestScreen && canvasMounted && (
            <div
              className="absolute right-3 bottom-3 z-20 max-[900px]:bottom-20"
              data-menu-root
              style={leftInset ? { bottom: 76 } : undefined}
            >
              <button
                type="button"
                onClick={() => setZoomMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={zoomMenuOpen}
                aria-label={`Zoom: ${Math.round(canvasScale * 100)} %`}
                className="flex h-9 items-center gap-1 rounded-[12px] bg-[#16181D] px-3 text-xs font-semibold text-white tabular-nums shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {Math.round(canvasScale * 100)} %
                <SiteIcon name="chevronDown" className="h-4 w-4" />
              </button>
              {zoomMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 bottom-10 z-50 w-44 rounded-[12px] border border-[var(--sit-line,#E6E8EE)] bg-white p-1 text-xs shadow-lg"
                >
                  {(
                    [
                      ["Acercar", (c: CanvasController) => c.zoomIn()],
                      ["Alejar", (c: CanvasController) => c.zoomOut()],
                      ["Ajustar al ancho", (c: CanvasController) => c.fitWidth()],
                      ["Ver todo (Shift+1)", (c: CanvasController) => c.fitAll()],
                      ["50 %", (c: CanvasController) => c.setZoom(0.5)],
                      ["100 %", (c: CanvasController) => c.setZoom(1)],
                    ] as Array<[string, (c: CanvasController) => void]>
                  ).map(([label, action]) => (
                    <button
                      key={label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        withCanvas(action);
                        setZoomMenuOpen(false);
                      }}
                      className="block min-h-11 w-full rounded px-2 py-1.5 text-left hover:bg-stone-100"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Propiedades / asistente (derecha) */}
        {guestScreen ? (
          <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-[var(--sit-line,#E6E8EE)]">
            <p className="sticky top-0 z-10 border-b border-[var(--sit-line,#E6E8EE)] bg-white px-5 py-3 text-lg font-bold text-[var(--sit-ink,#16181D)]">
              Pantalla del huésped
            </p>
            <GuestScreensOptions
              hotelId={hotelId}
              content={draft}
              editorScreen={guestScreen}
              selectedPartKey={guestPart}
              onChangeContent={(next, historyKey) => applyDraft(next, false, historyKey)}
              onUpload={uploadFile}
              onSelectPart={setGuestPart}
            />
          </aside>
        ) : boardMode ? (
          <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-[var(--sit-line,#E4E4DF)]">
            <p className="border-b border-[var(--sit-line,#E4E4DF)] bg-white px-3 py-2 text-xs font-semibold uppercase text-stone-500">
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
              <p className="text-xs text-stone-500">
                Las posiciones de las páginas en esta vista son solo para ordenarte: no cambian el
                sitio publicado ni el orden del menú. Esc en «Editar», sin nada seleccionado,
                vuelve acá.
              </p>
            </div>
            {message && (
              <p className="mt-auto border-t border-[var(--sit-line,#E4E4DF)] px-3 py-2 text-xs text-stone-600">{message}</p>
            )}
          </aside>
        ) : (
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-[var(--sit-line,#E4E4DF)]">
          <p className="sticky top-0 z-10 border-b border-[var(--sit-line,#E4E4DF)] bg-white px-3 py-2 text-xs font-semibold uppercase text-stone-500">
            Propiedades
          </p>


          {(multiSelected ? (
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-700">
                  {selectedIds.length} objetos seleccionados
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs text-stone-500 underline hover:text-stone-700"
                >
                  Quitar selección
                </button>
              </div>

              <p className="text-xs leading-relaxed text-stone-500">
                Shift+clic suma o quita objetos y Ctrl+A elige todo menos bloqueados y ocultos. Arrastrá
                cualquiera para moverlos juntos; estirá o girá desde el marco punteado; alineá, agrupá o
                borrá desde la barra arriba del lienzo.
              </p>
            </div>
          ) : selected ? (
            <div className="space-y-4 p-5">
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
                <span className="text-xs text-stone-400">#{selected.id}</span>
              </div>
              {selected.locked && (
                <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900">
                  <SiteIcon name="lock" className="mr-1 inline h-4 w-4 align-[-3px]" />
                  Bloqueado: no se mueve ni se redimensiona. Desbloquealo para editarlo.
                </p>
              )}

              <PosiGrid
                key={selected.id}
                x={selected.x}
                y={selected.y}
                w={selected.w}
                h={selected.h}
                rotation={rotationOf(selected)}
                disabled={selected.locked}
                onCommit={(patch) => updateObject(selected.id, patch)}
              />

              {propsAvailableTabs.length > 1 && (
                <div
                  role="tablist"
                  aria-label="Propiedades"
                  className="flex gap-4 border-b border-[var(--sit-line,#E6E8EE)]"
                >
                  {propsAvailableTabs.map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={effectiveTab === tab}
                      onClick={() => selectPropsTab(tab)}
                      className={`min-h-11 px-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                        effectiveTab === tab
                          ? "border-b-2 border-[var(--sit-accent,#134E48)] font-bold text-[var(--sit-accent,#134E48)]"
                          : "font-medium text-stone-500 hover:text-stone-800"
                      }`}
                    >
                      {tab === "contenido" ? "Contenido" : tab === "diseno" ? "Diseño" : "Disposición"}
                    </button>
                  ))}
                </div>
              )}

              {selected.type === "text" && (
                <>
                  <Section title="Texto" tab="contenido" activeTab={effectiveTab}>
                    <textarea
                      aria-label="Texto"
                      value={selected.text ?? ""}
                      onChange={(e) => updateObject(selected.id, { text: e.target.value })}
                      rows={4}
                      className={inputClass}
                    />
                    <ChoiceRow
                      label="Estilo"
                      options={TEXT_STYLES}
                      value={activeTextStyle(selected)}
                      onChange={(id) => updateObject(selected.id, textStylePatch(id))}
                    />
                    <ThemeColorPicker
                      label="Color del texto"
                      value={selected.color ?? draft.theme.text}
                      theme={draft.theme}
                      onChange={(v) => updateObject(selected.id, { color: v })}
                    />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateObject(selected.id, { bold: !selected.bold })}
                        aria-pressed={Boolean(selected.bold)}
                        className={`rounded border px-2 py-1 text-xs font-bold ${
                          selected.bold ? "border-brand-800 bg-[var(--sit-accent,#134E48)] text-white" : "border-stone-300"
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
                              ? "border-brand-800 bg-[var(--sit-accent,#134E48)] text-white"
                              : "border-stone-300"
                          }`}
                          title={a === "left" ? "Izquierda" : a === "center" ? "Centro" : "Derecha"}
                        >
                          <AlignIcon kind={a === "left" ? "left" : a === "center" ? "hcenter" : "right"} />
                        </button>
                      ))}
                    </div>
                  </Section>
                  <Section title="Fuente y tamaño" tab="diseno" activeTab={effectiveTab} defaultOpen={false}>
                    <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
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
                    <NumField
                      label="Tamaño"
                      value={selected.fontSize ?? 24}
                      min={8}
                      onChange={(v) => updateObject(selected.id, { fontSize: v })}
                    />
                  </Section>
                </>
              )}

              {selected.type === "shape" && (
                <Section title="Forma" tab="contenido" activeTab={effectiveTab}>
                  <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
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
                <Section title="Trazo libre" tab="contenido" activeTab={effectiveTab}>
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
                  <p className="mt-2 text-xs leading-snug text-stone-500">
                    Con el trazo seleccionado se ven sus puntos: arrastrá uno para moverlo o tocá
                    «Editar puntos» en la barra del lienzo. En modo edición, clic sobre la línea
                    agrega un punto, Supr borra el elegido y Esc o clic fuera sale.
                  </p>
                </Section>
              )}

              {selected.type === "image" && (
                <>
                  <Section title="Imagen" tab="contenido" activeTab={effectiveTab}>
                    <div className="overflow-hidden rounded-lg border border-[var(--sit-line,#E4E4DF)] bg-stone-100">
                      {selected.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={selected.url}
                          alt=""
                          className="h-28 w-full"
                          style={{ objectFit: imageFit(selected) }}
                        />
                      ) : (
                        <div className="flex h-28 items-center justify-center text-xs text-stone-400">
                          Sin foto
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => imagePanelFileRef.current?.click()}
                      className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-medium hover:bg-stone-100"
                    >
                      Cambiar foto
                    </button>
                    <input
                      ref={imagePanelFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      aria-hidden="true"
                      tabIndex={-1}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        const url = await uploadFile(file);
                        if (url) updateObject(selected.id, { url });
                      }}
                    />
                    <ChoiceRow
                      label="Recorte"
                      options={[
                        { id: "cover", label: "Llenar" },
                        { id: "contain", label: "Entera" },
                      ]}
                      value={imageFit(selected)}
                      onChange={(id) => updateObject(selected.id, { fit: id === "contain" ? "contain" : undefined })}
                    />
                    <ChoiceRow
                      label="Esquinas"
                      options={IMAGE_CORNERS}
                      value={imageCorner(selected.radius)}
                      onChange={(id) =>
                        updateObject(selected.id, {
                          radius: cornerRadius(id),
                        })
                      }
                    />
                    <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                      Descripción (obligatoria para publicar)
                      <input
                        value={selected.alt ?? ""}
                        onChange={(e) => updateObject(selected.id, { alt: e.target.value })}
                        placeholder="Ej.: Habitación doble con vista a la laguna"
                        aria-invalid={!selected.alt?.trim()}
                        className={`${inputClass} ${
                          selected.alt?.trim() ? "" : "border-red-300 bg-red-50/50"
                        }`}
                      />
                      <span className="text-xs font-normal text-stone-400">
                        Contá qué se ve: la leen los buscadores y quienes usan lector de pantalla.
                      </span>
                    </label>
                  </Section>
                  <Section title="Dirección de la imagen" tab="diseno" activeTab={effectiveTab} defaultOpen={false}>
                    <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                      Dirección (URL)
                      <input
                        value={selected.url ?? ""}
                        onChange={(e) => updateObject(selected.id, { url: e.target.value })}
                        className={inputClass}
                      />
                    </label>
                  </Section>
                </>
              )}

              {selected.type === "carousel" && (
                <Section title="Carrusel" tab="contenido" activeTab={effectiveTab}>
                  <p className="text-xs leading-snug text-stone-500">
                    Se muestran de a una. Podés usar JPG, PNG, WebP o GIF animado; máximo 5 MB por
                    archivo.
                  </p>
                  <label className="mb-2 flex flex-col gap-0.5 text-xs font-medium text-stone-500">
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
                        className="rounded border border-[var(--sit-line,#E4E4DF)] bg-stone-50 p-2"
                      >
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-xs font-semibold text-stone-600">
                            Foto {index + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeCarouselImage(selected.id, index)}
                            disabled={(selected.images?.length ?? 0) <= 1}
                            className="text-xs text-red-700 underline hover:text-red-800 disabled:opacity-40"
                          >
                            Quitar
                          </button>
                        </div>
                        <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                          Dirección (URL)
                          <input
                            value={image.url}
                            onChange={(e) =>
                              updateCarouselImage(selected.id, index, { url: e.target.value })
                            }
                            className={inputClass}
                          />
                        </label>
                        <label className="mt-1 flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                          Descripción (obligatoria para publicar)
                          <input
                            id={`carrusel-${selected.id}-alt-${index}`}
                            value={image.alt ?? ""}
                            onChange={(e) =>
                              updateCarouselImage(selected.id, index, { alt: e.target.value })
                            }
                            placeholder="Ej.: Vista de la pileta al atardecer"
                            aria-invalid={Boolean(image.url?.trim()) && !image.alt?.trim()}
                            className={`${inputClass} ${
                              image.url?.trim() && !image.alt?.trim() ? "border-red-300 bg-red-50/50" : ""
                            }`}
                          />
                        </label>
                        <label className="mt-1 block cursor-pointer rounded border border-stone-300 bg-white px-2 py-1 text-center text-xs font-medium text-stone-600 hover:bg-stone-100">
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
                <p className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-2.5 text-xs leading-relaxed text-stone-600">
                  Este bloque muestra el buscador de disponibilidad y el formulario de reserva real del hotel.
                  No se edita acá: cambiá el tamaño o la posición para ubicarlo en la página.
                </p>
              )}

              {selected.type === "video" && (
                <Section title="Video" tab="contenido" activeTab={effectiveTab}>
                  <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                    Enlace de YouTube o Vimeo
                    <input
                      key={selected.id}
                      defaultValue={
                        videoRefOf(selected) ? videoCanonicalUrl(videoRefOf(selected)!) : ""
                      }
                      disabled={selected.locked}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) {
                          setVideoLinkError(null);
                          updateObject(selected.id, { videoId: undefined, videoProvider: undefined });
                          return;
                        }
                        const parsed = parseVideoUrl(raw);
                        if (!parsed) {
                          setVideoLinkError(
                            "Pegá un enlace válido de YouTube (watch, youtu.be o shorts) o de Vimeo.",
                          );
                          return;
                        }
                        setVideoLinkError(null);
                        updateObject(selected.id, {
                          videoProvider: parsed.provider,
                          videoId: parsed.id,
                        });
                      }}
                      placeholder="https://www.youtube.com/watch?v=…"
                      className={`${inputClass} disabled:bg-stone-100`}
                    />
                  </label>
                  {videoLinkError && (
                    <p role="alert" className="text-xs font-medium text-red-700">
                      {videoLinkError}
                    </p>
                  )}
                  <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                    Texto alternativo
                    <input
                      value={selected.alt ?? ""}
                      disabled={selected.locked}
                      onChange={(e) => updateObject(selected.id, { alt: e.target.value })}
                      placeholder="Ej.: Video de la pileta y el quincho"
                      className={`${inputClass} disabled:bg-stone-100`}
                    />
                  </label>
                  <p className="text-xs leading-snug text-stone-500">
                    En el sitio se ve primero la portada; el reproductor carga recién al tocar
                    reproducir.
                  </p>
                </Section>
              )}

              {selected.type === "button" && (
                <>
                  <Section title="Botón" tab="contenido" activeTab={effectiveTab}>
                    <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                      Texto del botón
                      <input
                        value={selected.label ?? ""}
                        onChange={(e) => updateObject(selected.id, { label: e.target.value })}
                        className={inputClass}
                        placeholder="Reservar"
                      />
                    </label>
                    <div>
                      <p className="mb-1 text-xs font-medium text-stone-500">Al tocarlo…</p>
                      <LinkEditor
                        link={selectedLinkValue(selected)}
                        isButton
                        pages={pages}
                        onChange={(link) => setObjectLink(selected.id, link)}
                      />
                    </div>
                    <ChoiceRow
                      label="Aspecto"
                      options={BUTTON_VARIANTS}
                      value={selected.variant ?? "filled"}
                      onChange={(id) => updateObject(selected.id, { variant: id === "filled" ? undefined : id })}
                    />
                    <ThemeColorPicker
                      label={(selected.variant ?? "filled") === "filled" ? "Color del botón" : "Color del borde y la letra"}
                      value={selected.fill && selected.fill !== "none" ? selected.fill : draft.theme.primary}
                      theme={draft.theme}
                      onChange={(v) => updateObject(selected.id, { fill: v })}
                    />
                  </Section>
                  <Section title="Letra y bordes" tab="diseno" activeTab={effectiveTab} defaultOpen={false}>
                    {(selected.variant ?? "filled") !== "filled" && (
                      <p className="text-xs leading-snug text-stone-500">
                        Con el aspecto «{selected.variant === "outline" ? "Borde" : "Texto"}», la letra usa el
                        color de arriba («Color del borde y la letra»).
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      {/* La letra solo tiene color propio en «Lleno»: en Borde/Texto usa el color del botón (buttonPaint). */}
                      {(selected.variant ?? "filled") === "filled" && (
                        <ColorField
                          label="Color de la letra"
                          value={selected.color ?? "#ffffff"}
                          onChange={(v) => updateObject(selected.id, { color: v })}
                        />
                      )}
                      <NumField
                        label="Tamaño"
                        value={selected.fontSize ?? 18}
                        min={8}
                        onChange={(v) => updateObject(selected.id, { fontSize: v })}
                      />
                      <NumField
                        label="Radio"
                        value={buttonRadius(selected)}
                        min={0}
                        onChange={(v) => updateObject(selected.id, { radius: v })}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => updateObject(selected.id, { bold: !selected.bold })}
                      aria-pressed={Boolean(selected.bold)}
                      className={`rounded border px-2 py-1 text-xs font-bold ${
                        selected.bold ? "border-brand-800 bg-[var(--sit-accent,#134E48)] text-white" : "border-stone-300"
                      }`}
                    >
                      Negrita
                    </button>
                  </Section>
                </>
              )}

              {effectiveTab === "posicion" && alignSection()}

              {selected.type !== "button" && selected.type !== "booking" && (
                <Section title="Enlace" tab="contenido" activeTab={effectiveTab} defaultOpen={false}>
                  <LinkEditor
                    link={selected.link}
                    pages={pages}
                    onChange={(link) => setObjectLink(selected.id, link)}
                  />
                </Section>
              )}

              <Section title="Celular" tab="posicion" activeTab={effectiveTab} defaultOpen={false}>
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
                    <p className="text-xs leading-relaxed text-stone-500">
                      Las formas decorativas se ocultan en celular por defecto;
                      desmarcá esta casilla para mostrarla.
                    </p>
                  )}
                <label className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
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

              <Section title="Capa" tab="posicion" activeTab={effectiveTab} defaultOpen={false}>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveLayer(1)}
                    className="flex-1 rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  >
                    <SiteIcon name="chevronUp" className="mr-1 inline h-4 w-4 align-[-3px]" />
                    Subir
                  </button>
                  <button
                    type="button"
                    onClick={() => moveLayer(-1)}
                    className="flex-1 rounded border border-stone-300 px-2 py-1 text-xs hover:bg-stone-100"
                  >
                    <SiteIcon name="chevronDown" className="mr-1 inline h-4 w-4 align-[-3px]" />
                    Bajar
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
            <div className="space-y-4 p-5">
              <section>
                <h3 className="mb-1.5 text-xs font-semibold uppercase text-stone-500">Lienzo</h3>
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

              <div className="border-t border-[var(--sit-line,#E4E4DF)] pt-3">{siteStyleSection()}</div>

              <section className="border-t border-[var(--sit-line,#E4E4DF)] pt-3">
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
            <p className="mt-auto border-t border-[var(--sit-line,#E4E4DF)] px-3 py-2 text-xs text-stone-600">{message}</p>
          )}
        </aside>
        )}
      </div>

      {/* Primer arranque (sitio vacío) */}
      {startStep !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="start-title"
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
          >
            {startStep === 1 ? (
              <>
                <h2 id="start-title" className="text-lg font-semibold text-stone-800">
                  ¿Cómo querés que arranque tu sitio?
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Elegí un diseño para empezar; después cambiás todo lo que quieras.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label="Plantilla de inicio">
                  {[...SITE_TEMPLATES.map((tpl) => ({ id: tpl.id, name: tpl.name, tpl })), { id: "blank", name: "Empezar en blanco", tpl: null }].map(
                    (option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={startTemplate === option.id}
                        onClick={() => setStartTemplate(option.id)}
                        className={`flex flex-col rounded-xl border p-2 text-left ${
                          startTemplate === option.id
                            ? "border-brand-800 ring-2 ring-brand-800"
                            : "border-[var(--sit-line,#E4E4DF)] hover:border-stone-400"
                        }`}
                      >
                        <span className="flex h-32 items-center justify-center overflow-hidden rounded-lg bg-stone-100 p-1.5">
                          {option.tpl ? (
                            <TemplatePreview tpl={option.tpl} />
                          ) : (
                            <SiteIcon name="plus" className="h-8 w-8 text-stone-300" />
                          )}
                        </span>
                        <span className="mt-1.5 text-xs font-semibold text-stone-800">{option.name}</span>
                      </button>
                    ),
                  )}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3" role="radiogroup" aria-label="Tipo de sitio inicial">
                  {(
                    [
                      ["single", "Una página", "Todo en una página que se recorre hacia abajo"],
                      ["multi", "Varias páginas", "Con menú: inicio, habitaciones, contacto…"],
                    ] as const
                  ).map(([value, label, hint]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={startSiteType === value}
                      onClick={() => setStartSiteType(value)}
                      className={`rounded-lg border px-3 py-2 text-left ${
                        startSiteType === value ? "border-brand-800 bg-brand-50" : "border-[var(--sit-line,#E4E4DF)] hover:bg-stone-50"
                      }`}
                    >
                      <span className="block text-xs font-semibold text-stone-800">{label}</span>
                      <span className="block text-xs text-stone-500">{hint}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStartStep(null)}
                    className="text-xs text-stone-500 underline hover:text-stone-700"
                  >
                    Ahora no
                  </button>
                  <button
                    type="button"
                    onClick={() => setStartStep(2)}
                    className="rounded-lg bg-brand-800 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                  >
                    Siguiente
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id="start-title" className="text-lg font-semibold text-stone-800">
                  Datos de tu hotel
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Los traemos de Ajustes y los ponemos en los textos del sitio. Cambiarlos acá no modifica Ajustes.
                </p>
                {(() => {
                  const tpl = SITE_TEMPLATES.find((t) => t.id === startTemplate);
                  const fotos = tpl?.canvas.objects.filter(
                    (o) => o.type === "image" && o.placeholder && !o.hidden,
                  ).length ?? 0;
                  return fotos > 0 ? (
                    <p className="mt-3 max-w-xl rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                      Faltan tus fotos: esta plantilla trae {fotos}{" "}
                      {fotos === 1 ? "imagen marcada" : "imágenes marcadas"} con el lugar de cada
                      foto. Podés cambiarlas después desde el panel de cada imagen («Cambiar foto»).
                    </p>
                  ) : null;
                })()}
                <div className="mt-4 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["name", "Nombre del hotel", "Hotel…"],
                      ["whatsapp", "WhatsApp", "+54 9 …"],
                      ["address", "Dirección", "Calle y número, ciudad"],
                      ["email", "Email de contacto", "reservas@…"],
                    ] as const
                  ).map(([key, label, placeholder]) => (
                    <label key={key} className="flex flex-col gap-0.5 text-xs font-medium text-stone-500">
                      {label}
                      <input
                        value={startData[key]}
                        placeholder={placeholder}
                        onChange={(e) => setStartData((current) => ({ ...current, [key]: e.target.value }))}
                        className={inputClass}
                      />
                    </label>
                  ))}
                  <div className="flex flex-col gap-1 text-xs font-medium text-stone-500">
                    Logo (opcional)
                    <div className="flex items-center gap-2">
                      {startLogo && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={startLogo} alt="" className="h-10 w-10 rounded border border-[var(--sit-line,#E4E4DF)] object-contain" />
                      )}
                      <label className="cursor-pointer rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100">
                        {startLogo ? "Cambiar logo" : "Subir logo"}
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (!file) return;
                            const url = await uploadFile(file);
                            if (url) setStartLogo(url);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
                <div className="mt-5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStartStep(1)}
                    className="rounded-lg border border-stone-300 px-3 py-2 text-xs font-medium hover:bg-stone-100"
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    onClick={finishStart}
                    className="rounded-lg bg-brand-800 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                  >
                    Crear mi sitio
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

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

            <div className="mb-5 border-b border-[var(--sit-line,#E4E4DF)] pb-4">
              <h3 className="text-sm font-semibold text-stone-800">Estilo de las pantallas</h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Cómo se ven «Reservar» y «Mi estadía» para el huésped, con los colores de tu sitio.
                Cambiarlo no borra el resto de tu borrador ni la plantilla elegida.
              </p>
              <label className="mt-2 block text-sm text-stone-700">
                Estilo de las pantallas
                <select
                  aria-label="Estilo de las pantallas"
                  value={draft.guestScreens?.style ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    applyDraft(
                      withGuestStyle(draftRef.current, v === "galeria" ? "galeria" : undefined),
                      false,
                    );
                    setMessage(
                      v === "galeria"
                        ? "Estilo Galería elegido para las pantallas del huésped. Se guarda solo; publicalo cuando quieras."
                        : "Las pantallas del huésped vuelven a verse como hoy. Se guarda solo; publicalo cuando quieras.",
                    );
                  }}
                  className="mt-1 block min-h-11 w-full max-w-xs rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-brand-800"
                >
                  <option value="">Como hoy</option>
                  <option value="galeria">Galería</option>
                </select>
              </label>
            </div>

            <div className="mb-5 border-b border-[var(--sit-line,#E4E4DF)] pb-4">
              <h3 className="text-sm font-semibold text-stone-800">Mis plantillas</h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Guardá el diseño actual del borrador (máximo 3 por hotel; al guardar la cuarta se borra la más
                antigua). Restaurar reemplaza el borrador —se puede deshacer— y nunca toca lo publicado.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  aria-label="Nombre de mi plantilla"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="Nombre de mi plantilla"
                  maxLength={80}
                  className="min-h-11 min-w-52 flex-1 rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-brand-800"
                />
                <button
                  type="button"
                  onClick={() => void saveOwnTemplate()}
                  disabled={savingTemplate}
                  className="inline-flex min-h-11 items-center rounded-lg bg-brand-800 px-4 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  Guardar mi plantilla
                </button>
              </div>
              {savedTemplates.length === 0 ? (
                <p className="mt-2 text-xs text-stone-500">Todavía no guardaste plantillas propias.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {savedTemplates.map((tpl) => (
                    <li
                      key={tpl.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--sit-line,#E4E4DF)] px-3 py-2"
                    >
                      <span className="text-sm text-stone-700">
                        <span className="font-medium">{tpl.name}</span>{" "}
                        <span className="text-xs text-stone-400">· {formatSavedDate(tpl.created_at)}</span>
                      </span>
                      {restoreConfirmId === tpl.id ? (
                        <span className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                          ¿Reemplaza el borrador actual? Se puede deshacer.
                          <button
                            type="button"
                            onClick={() => restoreSavedTemplate(tpl)}
                            className="inline-flex min-h-11 items-center rounded-lg bg-brand-800 px-3 text-sm font-medium text-white hover:bg-brand-700"
                          >
                            Confirmar restauración
                          </button>
                          <button
                            type="button"
                            onClick={() => setRestoreConfirmId(null)}
                            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-3 text-sm hover:bg-stone-100"
                          >
                            Cancelar
                          </button>
                        </span>
                      ) : deleteConfirmId === tpl.id ? (
                        <span className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                          ¿Borrar esta plantilla? No afecta al borrador actual.
                          <button
                            type="button"
                            onClick={() => void removeSavedTemplate(tpl)}
                            className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 text-sm font-medium text-white hover:bg-red-600"
                          >
                            Confirmar borrado
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(null)}
                            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-3 text-sm hover:bg-stone-100"
                          >
                            Cancelar
                          </button>
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteConfirmId(null);
                              setRestoreConfirmId(tpl.id);
                            }}
                            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-3 text-sm font-medium hover:bg-stone-100"
                          >
                            Restaurar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRestoreConfirmId(null);
                              setDeleteConfirmId(tpl.id);
                            }}
                            className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-3 text-sm font-medium text-red-700 hover:bg-red-50"
                          >
                            Borrar
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SITE_TEMPLATES.map((tpl) => (
                <div key={tpl.id} className="flex flex-col rounded-xl border border-[var(--sit-line,#E4E4DF)] p-3">
                  <div className="flex h-44 items-center justify-center overflow-hidden rounded-lg bg-stone-100 p-2">
                    <TemplatePreview tpl={tpl} />
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-stone-800">{tpl.name}</h3>
                  <p className="mt-0.5 flex-1 text-xs leading-relaxed text-stone-500">{tpl.description}</p>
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
