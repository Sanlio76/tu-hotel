"use client";

import { buttonPaint, imageFit } from "@/lib/site-object-style";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";

import { cloneObjects, newObjectId } from "@/lib/canvas-objects";
import {
  isCurveNode,
  pathFromPoints,
  pathScale,
  pointsFromPathData,
  pointOnSegment,
  round,
  splitSegment,
} from "@/lib/canvas-geometry";
import { formatCm, PX_PER_CM } from "@/lib/canvas-units";
import { rotateSelection, scaleSelection, selectionFrame } from "@/lib/canvas-selection";
import { carouselStyleLabel } from "@/lib/carousel-styles";
import { rotationOf } from "@/lib/website-model";
import { videoRefOf, videoThumbnailUrl } from "@/lib/video-embed";
import type { CanvasObject, PathPoint, ShapeKind } from "@/lib/website";

import { SiteIcon, type SiteIconName } from "./site-icons";

type Guide = { axis: "x" | "y"; pos: number };
type Tool =
  | "select"
  | "hand"
  | "text"
  | "shape"
  | "pen"
  | "image"
  | "button"
  | "booking";
type PenPoint = PathPoint;

/** Puntos de redimensión (esquinas y lados) y su cursor. */
type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const RESIZE_HANDLES: Array<{
  handle: ResizeHandle;
  left: string;
  top: string;
  cursor: string;
}> = [
  { handle: "nw", left: "-5px", top: "-5px", cursor: "nwse-resize" },
  { handle: "n", left: "50%", top: "-5px", cursor: "ns-resize" },
  { handle: "ne", left: "calc(100% - 5px)", top: "-5px", cursor: "nesw-resize" },
  { handle: "e", left: "calc(100% - 5px)", top: "50%", cursor: "ew-resize" },
  { handle: "se", left: "calc(100% - 5px)", top: "calc(100% - 5px)", cursor: "nwse-resize" },
  { handle: "s", left: "50%", top: "calc(100% - 5px)", cursor: "ns-resize" },
  { handle: "sw", left: "-5px", top: "calc(100% - 5px)", cursor: "nesw-resize" },
  { handle: "w", left: "-5px", top: "50%", cursor: "ew-resize" },
];

const RULER = 24;
const SNAP = 6;
const GRID = 20;

/** Desplazamiento de la selección con las flechas (1 px; con Shift, 10 px). */
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Unidad de las reglas. El lienzo se guarda siempre en px. */
type Unit = "px" | "cm";

/** Valor en la unidad elegida (para mostrar en reglas y guías). */
function unitValue(px: number, unit: Unit): string {
  return unit === "cm" ? formatCm(px) : `${Math.round(px)} px`;
}

/** Marcas de una regla: cada 50 px (etiqueta cada 100) o cada 1 cm (etiqueta cada 5). */
function rulerTicks(length: number, unit: Unit): Array<{ pos: number; major: boolean; label: string | null }> {
  const out: Array<{ pos: number; major: boolean; label: string | null }> = [];
  if (unit === "cm") {
    const n = Math.floor(length / PX_PER_CM) + 1;
    for (let i = 0; i < n; i++) {
      const major = i % 5 === 0;
      out.push({ pos: i * PX_PER_CM, major, label: major ? String(i) : null });
    }
  } else {
    // A 12 px los rótulos necesitan aire: marca mayor cada 200 px (la menor, cada 50).
    for (let p = 0; p <= length; p += 50) {
      const major = p % 200 === 0;
      out.push({ pos: p, major, label: major ? String(p) : null });
    }
  }
  return out;
}

function clamp(s: number): number {
  return Math.max(0.05, Math.min(2, s));
}

function capturePointer(el: Element, pointerId: number) {
  try {
    (el as Element & { setPointerCapture?: (id: number) => void }).setPointerCapture?.(pointerId);
  } catch {
    // algunos entornos no permiten capturar el puntero; no es crítico
  }
}

function computeGuides(
  dragged: CanvasObject,
  others: CanvasObject[],
  width: number,
  height: number,
  extra: { xs: number[]; ys: number[] } = { xs: [], ys: [] },
): { guides: Guide[]; x: number; y: number } {
  const d = {
    left: dragged.x,
    centerX: dragged.x + dragged.w / 2,
    right: dragged.x + dragged.w,
    top: dragged.y,
    centerY: dragged.y + dragged.h / 2,
    bottom: dragged.y + dragged.h,
  };
  let bestDx = 0;
  let bestDxDist = SNAP;
  let bestDy = 0;
  let bestDyDist = SNAP;
  let guideX: number | null = null;
  let guideY: number | null = null;

  function checkX(candidate: number) {
    for (const dv of [d.left, d.centerX, d.right]) {
      const diff = candidate - dv;
      const dist = Math.abs(diff);
      if (dist < bestDxDist) {
        bestDxDist = dist;
        bestDx = diff;
        guideX = candidate;
      }
    }
  }

  function checkY(candidate: number) {
    for (const dv of [d.top, d.centerY, d.bottom]) {
      const diff = candidate - dv;
      const dist = Math.abs(diff);
      if (dist < bestDyDist) {
        bestDyDist = dist;
        bestDy = diff;
        guideY = candidate;
      }
    }
  }

  for (const o of others) {
    if (o.hidden) continue;
    checkX(o.x);
    checkX(o.x + o.w / 2);
    checkX(o.x + o.w);
    checkY(o.y);
    checkY(o.y + o.h / 2);
    checkY(o.y + o.h);
  }

  // centro del lienzo
  checkX(width / 2);
  checkY(height / 2);

  // bordes del lienzo
  checkX(0);
  checkX(width);
  checkY(0);
  checkY(height);

  // guías manuales (arrastradas desde las reglas)
  for (const gx of extra.xs) checkX(gx);
  for (const gy of extra.ys) checkY(gy);

  const guides: Guide[] = [];
  if (guideX !== null) guides.push({ axis: "x", pos: guideX });
  if (guideY !== null) guides.push({ axis: "y", pos: guideY });

  return { guides, x: dragged.x + bestDx, y: dragged.y + bestDy };
}

/** Herramientas que el editor puede elegir desde afuera (riel «Agregar»). */
export type CanvasTool = Tool;

/**
 * Controles del lienzo que usa el marco del editor (barra superior y riel):
 * zoom, herramientas y agregar elementos. Se exponen con `controllerRef`.
 */
export type CanvasController = {
  setTool: (tool: Tool, shape?: ShapeKind) => void;
  pickImage: () => void;
  pickVector: () => void;
  addBooking: () => void;
  addButton: () => void;
  addCarousel: () => void;
  addVideo: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitWidth: () => void;
  fitAll: () => void;
  setZoom: (scale: number) => void;
  /** Punto de la pantalla → px del lienzo (para soltar secciones). `null` si cae fuera. */
  clientToCanvas: (clientX: number, clientY: number) => { x: number; y: number } | null;
};

/** Color principal por defecto si el editor no pasa el del tema. */
const DEFAULT_PRIMARY = "#134e48";

export function CanvasEditor({
  width,
  height,
  background,
  objects,
  selectedIds,
  onSelect,
  onChange,
  onUpload,
  controllerRef,
  onScaleChange,
  renderSelectionToolbar,
  primaryColor = DEFAULT_PRIMARY,
  onGestureStart,
  onGestureEnd,
  leftInset = 0,
}: {
  width: number;
  height: number;
  background: string;
  objects: CanvasObject[];
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onChange: (objects: CanvasObject[]) => void;
  onUpload: (file: File) => Promise<string | null>;
  /** Controles para la barra superior y el riel del editor. */
  controllerRef?: Ref<CanvasController>;
  /** Avisa el zoom actual (para mostrarlo en la barra superior). */
  onScaleChange?: (scale: number) => void;
  /** Barrita sobre el objeto seleccionado (solo con uno seleccionado). */
  renderSelectionToolbar?: (obj: CanvasObject) => ReactNode;
  /** Color principal del tema: los botones sin color propio lo usan, igual que el sitio público. */
  primaryColor?: string;
  /** Agrupa todo un gesto (arrastre/estirar/girar) en un solo paso de deshacer, sin importar pausas. */
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  /** Desplazamiento izquierdo (panel superpuesto abierto): la barra de herramientas se centra en lo visible. */
  leftInset?: number;
}) {
  const [guides, setGuides] = useState<Guide[]>([]);
  const [drag, setDrag] = useState<{
    leadId: string;
    startX: number;
    startY: number;
    originals: Array<{ id: string; x: number; y: number }>;
    /** Si el clic no arrastra, la selección se reduce a estos ids. */
    collapseTo?: string[];
  } | null>(null);
  /** ¿El arrastre actual movió algo? Un clic sin movimiento reduce la selección. */
  const movedRef = useRef(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** Objeto aislado por doble clic dentro de su grupo: se mueve solo, sin salir del grupo. */
  const [isolatedId, setIsolatedId] = useState<string | null>(null);
  const aisladoVigente =
    isolatedId && selectedIds.length === 1 && selectedIds[0] === isolatedId ? isolatedId : null;
  const [resize, setResize] = useState<{
    id: string;
    handle: ResizeHandle;
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
  } | null>(null);
  const [marquee, setMarquee] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    additive: boolean;
    base: string[];
  } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [snapGrid, setSnapGrid] = useState(false);
  const [scale, setScale] = useState(1);
  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rect");
  const [creating, setCreating] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [penPoints, setPenPoints] = useState<PenPoint[]>([]);
  const [penCursor, setPenCursor] = useState<{ x: number; y: number } | null>(null);
  const [penDrag, setPenDrag] = useState<{ index: number; startX: number; startY: number } | null>(null);
  const [nodeEditId, setNodeEditId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<number | null>(null);
  const [dragNode, setDragNode] = useState<{
    id: string;
    index: number;
    start: { x: number; y: number };
    orig: PathPoint;
  } | null>(null);
  const [dragRotate, setDragRotate] = useState<{
    id: string;
    center: { x: number; y: number };
    startAngle: number;
    orig: number;
  } | null>(null);
  /** Estirar varios a la vez (Fase 2B): desde el marco y el estado originales del gesto. */
  const [groupResize, setGroupResize] = useState<{
    handle: ResizeHandle;
    startX: number;
    startY: number;
    origFrame: { x: number; y: number; w: number; h: number };
    originals: Array<{ id: string; x: number; y: number; w: number; h: number; fontSize?: number }>;
  } | null>(null);
  /** Girar varios a la vez (Fase 2B): alrededor del centro del marco. */
  const [groupRotate, setGroupRotate] = useState<{
    center: { x: number; y: number };
    startAngle: number;
    originals: Array<{ id: string; x: number; y: number; rotation: number }>;
  } | null>(null);
  const [guidesV, setGuidesV] = useState<number[]>([]);
  const [guidesH, setGuidesH] = useState<number[]>([]);
  /** Manija de curva que se está arrastrando (c1 = entrada, c2 = salida). */
  const [dragHandle, setDragHandle] = useState<{
    id: string;
    index: number;
    side: "c1" | "c2";
    orig: PathPoint;
  } | null>(null);
  const [unit, setUnit] = useState<Unit>("px");
  const [toolsMasAbierto, setToolsMasAbierto] = useState(false);
  /** Posición del puntero sobre el lienzo (para las marcas de las reglas). */
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [draftGuide, setDraftGuide] = useState<{ axis: "x" | "y"; pos: number } | null>(null);
  const guideAxisRef = useRef<"x" | "y" | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const shapeMenuRef = useRef<HTMLDetailsElement>(null);
  const svgRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const spaceRef = useRef(false);
  /** Punto del lienzo donde se soltará la imagen pedida con la herramienta I. */
  const imagePointRef = useRef<{ x: number; y: number } | null>(null);
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const fitWidth = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const pad = 40;
    setScale(clamp((el.clientWidth - pad) / (width + RULER)));
  }, [width]);

  const fitAll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const pad = 40;
    setScale(
      clamp(
        Math.min(
          (el.clientWidth - pad) / (width + RULER),
          (el.clientHeight - pad) / (height + RULER),
        ),
      ),
    );
  }, [width, height]);

  useEffect(() => {
    fitWidth();
  }, [fitWidth]);

  // Zoom con Ctrl + rueda sobre el lienzo (sin hacer zoom a la página).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onWheel(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      setScale((current) => clamp(current * factor));
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Espacio sostenido: el lienzo se mueve arrastrando, como en Figma.
  useEffect(() => {
    function isField(target: EventTarget | null) {
      const tag = (target as HTMLElement | null)?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    }
    function onDown(event: KeyboardEvent) {
      if (event.code !== "Space" || isField(event.target)) return;
      event.preventDefault();
      spaceRef.current = true;
      setSpaceHeld(true);
    }
    function onUp(event: KeyboardEvent) {
      if (event.code !== "Space") return;
      spaceRef.current = false;
      setSpaceHeld(false);
    }
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, []);

  // Menú de formas: se cierra con Esc (y el foco vuelve a la flecha) o tocando fuera.
  useEffect(() => {
    function close() {
      shapeMenuRef.current?.removeAttribute("open");
    }
    function onPointerDown(event: PointerEvent) {
      const menu = shapeMenuRef.current;
      if (!menu?.open || !(event.target instanceof Node)) return;
      if (!menu.contains(event.target)) close();
    }
    function onKeyDown(event: KeyboardEvent) {
      const menu = shapeMenuRef.current;
      if (!menu?.open || event.key !== "Escape") return;
      close();
      menu.querySelector("summary")?.focus();
    }
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  function zoomBy(factor: number) {
    setScale((s) => clamp(s * factor));
  }

  useEffect(() => {
    onScaleChange?.(scale);
  }, [scale, onScaleChange]);

  function chooseTool(next: Tool, shape?: ShapeKind) {
    if (next === "shape") setShapeKind(shape ?? "rect");
    setTool(next);
    setPenPoints([]);
    setPenDrag(null);
    setPenCursor(null);
  }

  useImperativeHandle(controllerRef, () => ({
    setTool: chooseTool,
    pickImage: () => fileRef.current?.click(),
    pickVector: () => svgRef.current?.click(),
    addBooking: () => addBookingAt(),
    addButton: () => addButtonAt(),
    addCarousel,
    addVideo,
    zoomIn: () => zoomBy(1.2),
    zoomOut: () => zoomBy(1 / 1.2),
    fitWidth,
    fitAll,
    setZoom: (value: number) => setScale(clamp(value)),
    clientToCanvas: (clientX: number, clientY: number) => {
      if (!canvasRef.current) return null;
      const point = toCanvas({ clientX, clientY });
      if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return null;
      return point;
    },
  }));

  function update(id: string, patch: Partial<CanvasObject>) {
    onChange(objects.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }

  function toCanvas(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const el = canvasRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  }

  function viewportCenter(w: number, h: number): { x: number; y: number } {
    const el = scrollRef.current;
    if (!el) return { x: Math.max(0, (width - w) / 2), y: 80 };
    const cx = (el.scrollLeft + el.clientWidth / 2) / scale - RULER;
    const cy = (el.scrollTop + el.clientHeight / 2) / scale - RULER;
    return {
      x: Math.max(0, Math.min(width - w, cx - w / 2)),
      y: Math.max(0, Math.min(height - h, cy - h / 2)),
    };
  }

  function createObject(kind: "text" | "shape", x: number, y: number, w: number, h: number) {
    const id = newObjectId();
    if (kind === "text") {
      const obj: CanvasObject = {
        id,
        type: "text",
        x,
        y,
        w,
        h,
        text: "Escribí tu texto",
        fontSize: 28,
        color: "#22302c",
        align: "left",
      };
      onChange([...objects, obj]);
      onSelect([id]);
      setEditingId(id);
    } else {
      const obj: CanvasObject = {
        id,
        type: "shape",
        shape: shapeKind,
        x,
        y,
        w,
        h,
        fill: shapeKind === "line" ? "none" : "#134e4822",
        stroke: "#134e48",
        strokeWidth: shapeKind === "line" ? 3 : 1,
        radius: 0,
      };
      onChange([...objects, obj]);
      onSelect([id]);
    }
    setTool("select");
  }

  function finishCreate() {
    if (!creating) return;
    const x = Math.min(creating.x, creating.x + creating.w);
    const y = Math.min(creating.y, creating.y + creating.h);
    const w = Math.abs(creating.w);
    const h = Math.abs(creating.h);
    setCreating(null);
    if (tool === "text") {
      createObject("text", x, y, Math.max(120, w || 320), Math.max(40, h || 80));
    } else if (tool === "shape") {
      createObject("shape", x, y, Math.max(20, w || 200), Math.max(20, h || 140));
    }
  }

  function addImage(file: File, at?: { x: number; y: number }) {
    return addImageWithFile(file, at);
  }

  async function addImageWithFile(file: File, at?: { x: number; y: number }) {
    const url = await onUpload(file);
    if (!url) return;
    const w = 320;
    const h = 220;
    const c = at
      ? {
          x: Math.max(0, Math.min(width - w, at.x - w / 2)),
          y: Math.max(0, Math.min(height - h, at.y - h / 2)),
        }
      : viewportCenter(w, h);
    const obj: CanvasObject = { id: newObjectId(), type: "image", x: c.x, y: c.y, w, h, url, alt: "" };
    onChange([...objects, obj]);
    onSelect([obj.id]);
  }

  function addBookingAt(at?: { x: number; y: number }) {
    const w = 420;
    const h = 320;
    const c = at
      ? {
          x: Math.max(0, Math.min(width - w, at.x - w / 2)),
          y: Math.max(0, Math.min(height - h, at.y - h / 2)),
        }
      : viewportCenter(w, h);
    const obj: CanvasObject = { id: newObjectId(), type: "booking", x: c.x, y: c.y, w, h };
    onChange([...objects, obj]);
    onSelect([obj.id]);
  }

  function addButtonAt(at?: { x: number; y: number }) {
    const w = 240;
    const h = 56;
    const c = at
      ? {
          x: Math.max(0, Math.min(width - w, at.x - w / 2)),
          y: Math.max(0, Math.min(height - h, at.y - h / 2)),
        }
      : viewportCenter(w, h);
    const obj: CanvasObject = {
      id: newObjectId(),
      type: "button",
      x: c.x,
      y: c.y,
      w,
      h,
      label: "Reservar",
      action: "reserve",
      // Sin `fill`: el botón nuevo sigue el color principal del tema (B6).
      color: "#ffffff",
      radius: 10,
      fontSize: 18,
    };
    onChange([...objects, obj]);
    onSelect([obj.id]);
  }

  function addCarousel() {
    const w = 560;
    const h = 340;
    const c = viewportCenter(w, h);
    const base = newObjectId();
    const obj: CanvasObject = {
      id: newObjectId(),
      type: "carousel",
      x: c.x,
      y: c.y,
      w,
      h,
      carouselStyle: "fade",
      images: [1, 2, 3].map((n) => ({
        url: `https://picsum.photos/seed/carrusel-${base}-${n}/1200/800`,
        alt: `Foto ${n}`,
      })),
    };
    onChange([...objects, obj]);
    onSelect([obj.id]);
  }

  function addVideo() {
    const w = 560;
    const h = 315;
    const c = viewportCenter(w, h);
    const obj: CanvasObject = {
      id: newObjectId(),
      type: "video",
      x: c.x,
      y: c.y,
      w,
      h,
      alt: "",
    };
    onChange([...objects, obj]);
    onSelect([obj.id]);
  }

  function cancelTool() {
    setTool("select");
    setCreating(null);
    setPenPoints([]);
    setPenDrag(null);
    setPenCursor(null);
  }

  const finishPen = useCallback(
    (closed: boolean) => {
      if (penPoints.length < 2) {
        cancelTool();
        return;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of penPoints) {
        for (const [px, py] of [
          [p.x, p.y],
          [p.c1x ?? p.x, p.c1y ?? p.y],
          [p.c2x ?? p.x, p.c2y ?? p.y],
        ]) {
          minX = Math.min(minX, px);
          minY = Math.min(minY, py);
          maxX = Math.max(maxX, px);
          maxY = Math.max(maxY, py);
        }
      }
      const local = penPoints.map((p) => ({
        x: p.x - minX,
        y: p.y - minY,
        c1x: p.c1x != null ? p.c1x - minX : undefined,
        c1y: p.c1y != null ? p.c1y - minY : undefined,
        c2x: p.c2x != null ? p.c2x - minX : undefined,
        c2y: p.c2y != null ? p.c2y - minY : undefined,
      }));
      const w = Math.max(1, maxX - minX);
      const h = Math.max(1, maxY - minY);
      const obj: CanvasObject = {
        id: newObjectId(),
        type: "path",
        x: minX,
        y: minY,
        w,
        h,
        d: pathFromPoints(local, closed),
        baseW: w,
        baseH: h,
        closed,
        pts: local,
        fill: closed ? "#134e4822" : "none",
        stroke: "#134e48",
        strokeWidth: 2,
      };
      onChange([...objects, obj]);
      onSelect([obj.id]);
      setPenPoints([]);
      setPenDrag(null);
      setPenCursor(null);
      setTool("select");
      // Recién dibujado: queda en edición de nodos, con el último punto elegido.
      setNodeEditId(obj.id);
      setSelectedNode(local.length - 1);
    },
    [penPoints, objects, onChange, onSelect],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;

      // Ctrl+A fuera de un campo de texto elige todo menos bloqueados y ocultos (dentro, elige el texto).
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        if (typing) return;
        e.preventDefault();
        onSelect(objects.filter((o) => !o.locked && !o.hidden).map((o) => o.id));
        return;
      }

      // Atajos de herramienta y "Ajustar a pantalla" (fuera de campos de texto).
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.shiftKey && e.code === "Digit1") {
          e.preventDefault();
          fitAll();
          return;
        }
        if (!e.shiftKey) {
          const shortcuts: Record<string, Tool> = {
            v: "select",
            h: "hand",
            t: "text",
            r: "shape",
            i: "image",
            b: "button",
            p: "pen",
          };
          const nextTool = shortcuts[e.key.toLowerCase()];
          if (nextTool) {
            e.preventDefault();
            if (nextTool === "shape") setShapeKind("rect");
            setTool(nextTool);
            setPenPoints([]);
            setPenDrag(null);
            setPenCursor(null);
            return;
          }
        }
      }

      if (e.key === "Escape") {
        if (aisladoVigente && !editingId && !nodeEditId) {
          const iso = objects.find((o) => o.id === aisladoVigente);
          setIsolatedId(null);
          if (iso?.groupId) {
            onSelect(objects.filter((o) => o.groupId === iso.groupId).map((o) => o.id));
          }
          return;
        }
        if (nodeEditId) {
          exitNodeEdit();
        } else {
          cancelTool();
        }
        setMarquee(null);
        return;
      }
      if (e.key === "Enter" && tool === "pen") {
        e.preventDefault();
        finishPen(false);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && nodeEditId && selectedNode != null) {
        e.preventDefault();
        deleteNode();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !nodeEditId && selectedIds.length > 0) {
        const t = e.target as HTMLElement | null;
        const tag = t?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t?.isContentEditable) return;
        const borrables = objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
        if (borrables.length === 0) return;
        e.preventDefault();
        onChange(objects.filter((o) => !borrables.some((b) => b.id === o.id)));
        onSelect([]);
        return;
      }

      // flechas: mover la selección 1 px (Shift = 10 px)
      const paso = ARROWS[e.key];
      if (paso && !nodeEditId && selectedIds.length > 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const t = e.target as HTMLElement | null;
        const tag = t?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t?.isContentEditable) return;
        const movibles = objects.filter((o) => selectedIds.includes(o.id) && !o.locked);
        if (movibles.length === 0) return;
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = paso[0] * d;
        const dy = paso[1] * d;
        // ningún objeto puede salir por el borde izquierdo/superior
        const minX = Math.min(...movibles.map((o) => o.x));
        const minY = Math.min(...movibles.map((o) => o.y));
        const ax = Math.max(dx, -minX);
        const ay = Math.max(dy, -minY);
        if (ax === 0 && ay === 0) return;
        onChange(
          objects.map((o) =>
            movibles.some((m) => m.id === o.id) ? { ...o, x: o.x + ax, y: o.y + ay } : o,
          ),
        );
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function startDrag(e: React.PointerEvent, obj: CanvasObject) {
    if (tool !== "select") return;
    // bloqueado: no se agarra desde el lienzo (se selecciona en Capas para desbloquearlo)
    if (obj.locked) return;
    if (nodeEditId === obj.id) {
      // Editando nodos: el clic sobre el trazo agrega un punto (se maneja en onClick).
      e.stopPropagation();
      return;
    }
    if (nodeEditId && nodeEditId !== obj.id) exitNodeEdit();
    e.preventDefault();
    e.stopPropagation();
    setEditingId(null);
    movedRef.current = false;

    // Shift+clic agrega o quita de la selección; sin Shift, si ya era parte del
    // grupo se conserva el grupo (para poder arrastrarlo entero).
    // Un objeto agrupado arrastra y selecciona a todo su grupo.
    const grupo =
      aisladoVigente === obj.id
        ? [obj.id]
        : obj.groupId
          ? objects.filter((o) => o.groupId === obj.groupId).map((o) => o.id)
          : [obj.id];
    let ids: string[];
    if (e.shiftKey) {
      const yaEstaba = grupo.every((id) => selectedIds.includes(id));
      ids = yaEstaba
        ? selectedIds.filter((x) => !grupo.includes(x))
        : [...selectedIds, ...grupo.filter((id) => !selectedIds.includes(id))];
    } else {
      ids = grupo.every((id) => selectedIds.includes(id)) ? selectedIds : grupo;
    }
    onSelect(ids);
    // Al seleccionar de nuevo, ningún nodo queda elegido (sin manijas hasta tocar un punto).
    setSelectedNode(null);
    onGestureStart?.();
    if (!ids.includes(obj.id)) return;

    // Alt+arrastrar: se arrastran copias y el original queda donde estaba.
    if (e.altKey) {
      const originales = objects.filter((o) => ids.includes(o.id) && !o.locked);
      if (originales.length === 0) return;
      const copias = cloneObjects(originales, 0, 0);
      const lead = copias[originales.findIndex((o) => o.id === obj.id)] ?? copias[0];
      onChange([...objects, ...copias]);
      onSelect(copias.map((c) => c.id));
      setDrag({
        leadId: lead.id,
        startX: e.clientX,
        startY: e.clientY,
        originals: copias.map((c) => ({ id: c.id, x: c.x, y: c.y })),
      });
      capturePointer(e.currentTarget as Element, e.pointerId);
      return;
    }

    setDrag({
      leadId: obj.id,
      startX: e.clientX,
      startY: e.clientY,
      // los bloqueados que estén en la selección no se mueven
      originals: objects
        .filter((o) => ids.includes(o.id) && !o.locked)
        .map((o) => ({ id: o.id, x: o.x, y: o.y })),
      collapseTo: grupo,
    });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function moveDrag(e: React.PointerEvent) {
    if (!drag) return;
    const lead = drag.originals.find((o) => o.id === drag.leadId);
    const obj = objects.find((o) => o.id === drag.leadId);
    if (!lead || !obj) return;
    const nx = lead.x + (e.clientX - drag.startX) / scale;
    const ny = lead.y + (e.clientY - drag.startY) / scale;
    const moving = new Set(drag.originals.map((o) => o.id));
    const result = computeGuides(
      { ...obj, x: nx, y: ny },
      objects.filter((o) => !moving.has(o.id)),
      width,
      height,
      { xs: guidesV, ys: guidesH },
    );
    setGuides(result.guides);
    let fx = result.x;
    let fy = result.y;
    if (snapGrid) {
      fx = Math.round(fx / GRID) * GRID;
      fy = Math.round(fy / GRID) * GRID;
    }
    let dx = fx - lead.x;
    let dy = fy - lead.y;
    // ningún objeto del grupo puede salir por el borde izquierdo/superior
    const minX = Math.min(...drag.originals.map((o) => o.x));
    const minY = Math.min(...drag.originals.map((o) => o.y));
    if (minX + dx < 0) dx = -minX;
    if (minY + dy < 0) dy = -minY;
    if (dx === 0 && dy === 0) return;

    movedRef.current = true;
    const byId = new Map(drag.originals.map((o) => [o.id, o]));
    onChange(
      objects.map((o) => {
        const orig = byId.get(o.id);
        return orig ? { ...o, x: orig.x + dx, y: orig.y + dy } : o;
      }),
    );
  }

  function endDrag() {
    const d = drag;
    const movio = movedRef.current;
    movedRef.current = false;
    setDrag(null);
    setGuides([]);
    onGestureEnd?.();
    // Clic sin arrastre sobre un objeto que ya estaba en una selección múltiple:
    // la selección se reduce a ese objeto (o a su grupo), como en Figma/Illustrator.
    if (d && !movio && d.collapseTo && d.collapseTo.length < selectedIds.length) {
      onSelect(d.collapseTo);
    }
  }

  function startResize(e: React.PointerEvent, obj: CanvasObject, handle: ResizeHandle) {
    e.preventDefault();
    e.stopPropagation();
    onGestureStart?.();
    onSelect([obj.id]);
    setResize({
      id: obj.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      orig: { x: obj.x, y: obj.y, w: obj.w, h: obj.h },
    });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function moveResize(e: React.PointerEvent) {
    if (!resize) return;
    let dx = (e.clientX - resize.startX) / scale;
    let dy = (e.clientY - resize.startY) / scale;
    // Con giro, el arrastre se interpreta en el eje local del objeto.
    const rot = rotationOf(objects.find((o) => o.id === resize.id) ?? { rotation: 0 });
    if (rot !== 0) {
      const rad = (rot * Math.PI) / 180;
      const lx = dx * Math.cos(rad) + dy * Math.sin(rad);
      const ly = -dx * Math.sin(rad) + dy * Math.cos(rad);
      dx = lx;
      dy = ly;
    }
    const { orig, handle } = resize;
    let left = orig.x;
    let right = orig.x + orig.w;
    let top = orig.y;
    let bottom = orig.y + orig.h;

    if (handle.includes("w")) left = orig.x + dx;
    if (handle.includes("e")) right = orig.x + orig.w + dx;
    if (handle.startsWith("n")) top = orig.y + dy;
    if (handle.startsWith("s")) bottom = orig.y + orig.h + dy;

    const MIN = 24;
    if (right - left < MIN) {
      if (handle.includes("w")) left = right - MIN;
      else right = left + MIN;
    }
    if (bottom - top < MIN) {
      if (handle.startsWith("n")) top = bottom - MIN;
      else bottom = top + MIN;
    }

    // Mayús en esquinas: conserva la proporción original.
    if (e.shiftKey && handle.length === 2) {
      const ratio = orig.w / orig.h;
      const w = right - left;
      const h = bottom - top;
      if (w / orig.w >= h / orig.h) {
        const nh = w / ratio;
        if (handle.startsWith("n")) top = bottom - nh;
        else bottom = top + nh;
      } else {
        const nw = h * ratio;
        if (handle.includes("w")) left = right - nw;
        else right = left + nw;
      }
    }

    // Alt: redimensiona desde el centro.
    if (e.altKey) {
      const cx = orig.x + orig.w / 2;
      const cy = orig.y + orig.h / 2;
      const w = right - left;
      const h = bottom - top;
      left = cx - w / 2;
      right = cx + w / 2;
      top = cy - h / 2;
      bottom = cy + h / 2;
    }

    update(resize.id, {
      x: left,
      y: top,
      w: Math.max(MIN, right - left),
      h: Math.max(MIN, bottom - top),
    });
  }

  function endResize() {
    setResize(null);
    onGestureEnd?.();
  }

  function startRotate(e: React.PointerEvent, obj: CanvasObject) {
    if (obj.locked) return;
    e.preventDefault();
    e.stopPropagation();
    onGestureStart?.();
    onSelect([obj.id]);
    const el = e.currentTarget.closest<HTMLElement>("[data-canvas-object]");
    const rect = el?.getBoundingClientRect();
    const center = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: e.clientX, y: e.clientY };
    setDragRotate({
      id: obj.id,
      center,
      startAngle: (Math.atan2(e.clientY - center.y, e.clientX - center.x) * 180) / Math.PI,
      orig: rotationOf(obj),
    });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function moveRotate(e: React.PointerEvent, obj: CanvasObject) {
    if (!dragRotate || dragRotate.id !== obj.id) return;
    const angle = (Math.atan2(e.clientY - dragRotate.center.y, e.clientX - dragRotate.center.x) * 180) / Math.PI;
    const delta = (((angle - dragRotate.startAngle + 540) % 360) - 180);
    let next = (((dragRotate.orig + delta + 540) % 360) - 180);
    if (e.shiftKey) next = (((Math.round(next / 15) * 15 + 540) % 360) - 180);
    update(obj.id, { rotation: Math.round(next) });
  }

  function endRotate(e: React.PointerEvent) {
    e.stopPropagation();
    setDragRotate(null);
    onGestureEnd?.();
  }

  function resetRotation(e: React.MouseEvent, obj: CanvasObject) {
    e.stopPropagation();
    if (obj.locked) return;
    update(obj.id, { rotation: 0 });
  }

  // --- Selección múltiple (Fase 2B): estirar y girar varios desde el marco común ---

  function elegiblesSeleccion() {
    return objects.filter((o) => selectedIds.includes(o.id) && !o.locked && !o.hidden);
  }

  function startResizeGroup(e: React.PointerEvent, handle: ResizeHandle) {
    const frame = selectionFrame(objects, selectedIds);
    if (!frame) return;
    onGestureStart?.();
    e.preventDefault();
    e.stopPropagation();
    setGroupResize({
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origFrame: frame,
      originals: elegiblesSeleccion().map((o) => ({
        id: o.id,
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h,
        fontSize: o.fontSize,
      })),
    });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function moveResizeGroup(e: React.PointerEvent) {
    if (!groupResize) return;
    const dx = (e.clientX - groupResize.startX) / scale;
    const dy = (e.clientY - groupResize.startY) / scale;
    const { origFrame: orig, handle } = groupResize;
    let left = orig.x;
    let right = orig.x + orig.w;
    let top = orig.y;
    let bottom = orig.y + orig.h;
    if (handle.includes("w")) left = orig.x + dx;
    if (handle.includes("e")) right = orig.x + orig.w + dx;
    if (handle.startsWith("n")) top = orig.y + dy;
    if (handle.startsWith("s")) bottom = orig.y + orig.h + dy;
    // Esquinas: siempre en proporción (sin Shift). Lados: un solo sentido.
    // El freno por mínimos vive en scaleSelection (un solo lugar).
    if (handle.length === 2) {
      const ratio = orig.w / orig.h;
      const w = right - left;
      const h = bottom - top;
      if (w / orig.w >= h / orig.h) {
        const nh = w / ratio;
        if (handle.startsWith("n")) top = bottom - nh;
        else bottom = top + nh;
      } else {
        const nw = h * ratio;
        if (handle.includes("w")) left = right - nw;
        else right = left + nw;
      }
    }
    if (e.altKey) {
      const cx = orig.x + orig.w / 2;
      const cy = orig.y + orig.h / 2;
      const w = right - left;
      const h = bottom - top;
      left = cx - w / 2;
      right = cx + w / 2;
      top = cy - h / 2;
      bottom = cy + h / 2;
    }
    const byId = new Map(groupResize.originals.map((o) => [o.id, o]));
    const base = objects.map((o) => {
      const origObj = byId.get(o.id);
      return origObj ? { ...o, x: origObj.x, y: origObj.y, w: origObj.w, h: origObj.h, fontSize: origObj.fontSize } : o;
    });
    onChange(
      scaleSelection(base, groupResize.originals.map((o) => o.id), orig, {
        x: left,
        y: top,
        w: right - left,
        h: bottom - top,
      }, {
        scaleFont: handle.length === 2,
        mode: handle.length === 2 ? "corners" : handle.includes("w") || handle.includes("e") ? "x" : "y",
        handle,
        alt: e.altKey,
      }),
    );
  }

  function endResizeGroup() {
    setGroupResize(null);
    onGestureEnd?.();
  }

  function startRotateGroup(e: React.PointerEvent) {
    const frame = selectionFrame(objects, selectedIds);
    if (!frame) return;
    onGestureStart?.();
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget.closest<HTMLElement>("[data-selection-frame]");
    const rect = el?.getBoundingClientRect();
    const center = rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: e.clientX, y: e.clientY };
    setGroupRotate({
      center,
      startAngle: (Math.atan2(e.clientY - center.y, e.clientX - center.x) * 180) / Math.PI,
      originals: elegiblesSeleccion().map((o) => ({ id: o.id, x: o.x, y: o.y, rotation: rotationOf(o) })),
    });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function moveRotateGroup(e: React.PointerEvent) {
    if (!groupRotate) return;
    const angle = (Math.atan2(e.clientY - groupRotate.center.y, e.clientX - groupRotate.center.x) * 180) / Math.PI;
    let delta = ((angle - groupRotate.startAngle + 540) % 360) - 180;
    if (e.shiftKey) delta = Math.round(delta / 15) * 15;
    // Todo se calcula desde el estado original del gesto (sin acumular).
    const byId = new Map(groupRotate.originals.map((o) => [o.id, o]));
    const base = objects.map((o) => {
      const origObj = byId.get(o.id);
      return origObj ? { ...o, x: origObj.x, y: origObj.y, rotation: origObj.rotation } : o;
    });
    const origFrame = selectionFrame(base, groupRotate.originals.map((o) => o.id));
    if (!origFrame) return;
    onChange(
      rotateSelection(base, groupRotate.originals.map((o) => o.id), {
        x: origFrame.x + origFrame.w / 2,
        y: origFrame.y + origFrame.h / 2,
      }, delta),
    );
  }

  function endRotateGroup(e: React.PointerEvent) {
    e.stopPropagation();
    setGroupRotate(null);
    onGestureEnd?.();
  }

  function exitNodeEdit() {
    setNodeEditId(null);
    setSelectedNode(null);
    setDragNode(null);
  }

  /** Puntos de un trazo: los guardados (`pts`) o los recuperados de su `d` (solo lectura). */
  function parsedPath(obj: CanvasObject): { pts: PathPoint[]; closed: boolean } | null {
    if (obj.pts) return { pts: obj.pts, closed: obj.closed ?? false };
    if (!obj.d) return null;
    return pointsFromPathData(obj.d);
  }

  function pathPoints(obj: CanvasObject): PathPoint[] | null {
    return parsedPath(obj)?.pts ?? null;
  }

  /** Al primer arrastre de un trazo que solo traía `d`, se le materializan los `pts` (su `d` no cambia). */
  function ensurePathPts(obj: CanvasObject, pts: PathPoint[]) {
    if (obj.pts) return;
    const parsed = pointsFromPathData(obj.d ?? "");
    const closed = parsed?.closed ?? obj.closed ?? false;
    update(obj.id, { pts, closed, d: obj.d ?? pathFromPoints(pts, closed) });
  }

  function enterNodeEdit(obj: CanvasObject, index: number | null = null) {
    if (obj.type !== "path" || obj.locked) return;
    const pts = pathPoints(obj);
    if (!pts || pts.length === 0) return;
    onSelect([obj.id]);
    setNodeEditId(obj.id);
    setSelectedNode(index != null && pts[index] ? index : null);
  }

  function startGuide(e: React.PointerEvent, axis: "x" | "y") {
    e.preventDefault();
    e.stopPropagation();
    guideAxisRef.current = axis;
    const p = toCanvas(e);
    setDraftGuide({ axis, pos: axis === "x" ? p.x : p.y });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function moveGuide(e: React.PointerEvent) {
    const axis = guideAxisRef.current;
    if (!axis) return;
    const p = toCanvas(e);
    setDraftGuide({ axis, pos: axis === "x" ? p.x : p.y });
  }

  function endGuide(e: React.PointerEvent) {
    const axis = guideAxisRef.current;
    if (!axis) return;
    guideAxisRef.current = null;
    setDraftGuide(null);
    const p = toCanvas(e);
    const pos = Math.round(axis === "x" ? p.x : p.y);
    const max = axis === "x" ? width : height;
    if (pos < 0 || pos > max) return;
    if (axis === "x") setGuidesV((g) => [...g, pos]);
    else setGuidesH((g) => [...g, pos]);
  }

  function applyPathPoints(obj: CanvasObject, pts: PathPoint[]) {
    const closed = parsedPath(obj)?.closed ?? obj.closed ?? false;
    update(obj.id, {
      pts,
      closed,
      d: pathFromPoints(pts, closed),
    });
  }

  function startNodeDrag(e: React.PointerEvent, obj: CanvasObject, index: number) {
    const pts = pathPoints(obj);
    if (!pts || !pts[index]) return;
    e.preventDefault();
    e.stopPropagation();
    ensurePathPts(obj, pts);
    onGestureStart?.();
    onSelect([obj.id]);
    setSelectedNode(index);
    setDragNode({
      id: obj.id,
      index,
      start: toCanvas(e),
      orig: pts[index],
    });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function moveNode(e: React.PointerEvent, obj: CanvasObject) {
    const pts = pathPoints(obj);
    if (!dragNode || dragNode.id !== obj.id || !pts) return;
    const p = toCanvas(e);
    const { sx, sy } = pathScale(obj);
    const dx = (p.x - dragNode.start.x) / sx;
    const dy = (p.y - dragNode.start.y) / sy;
    const moved: PathPoint = {
      x: dragNode.orig.x + dx,
      y: dragNode.orig.y + dy,
      c1x: dragNode.orig.c1x != null ? dragNode.orig.c1x + dx : undefined,
      c1y: dragNode.orig.c1y != null ? dragNode.orig.c1y + dy : undefined,
      c2x: dragNode.orig.c2x != null ? dragNode.orig.c2x + dx : undefined,
      c2y: dragNode.orig.c2y != null ? dragNode.orig.c2y + dy : undefined,
    };
    applyPathPoints(
      obj,
      pts.map((pt, i) => (i === dragNode.index ? moved : pt)),
    );
  }

  function endNodeDrag(e: React.PointerEvent) {
    e.stopPropagation();
    setDragNode(null);
    onGestureEnd?.();
  }

  /** Clic sobre el trazo: agrega un nodo en el punto más cercano del segmento más cercano. */
  function addNodeAt(e: React.MouseEvent, obj: CanvasObject) {
    const allPts = pathPoints(obj);
    if (!allPts || allPts.length < 2) return;
    e.preventDefault();
    e.stopPropagation();
    const p = toCanvas(e);
    const { sx, sy } = pathScale(obj);
    const lx = (p.x - obj.x) / sx;
    const ly = (p.y - obj.y) / sy;

    const n = allPts.length;
    const segments = obj.closed ? n : n - 1;
    let best = { dist: Infinity, index: 0, t: 0.5 };
    for (let i = 0; i < segments; i++) {
      const a = allPts[i];
      const b = allPts[(i + 1) % n];
      for (let k = 1; k < 24; k++) {
        const t = k / 24;
        const q = pointOnSegment(a, b, t);
        const dist = Math.hypot(q.x - lx, q.y - ly);
        if (dist < best.dist) best = { dist, index: i, t };
      }
    }

    if (best.dist > 20) return;

    // afinar el punto dentro del tramo elegido
    {
      const a = allPts[best.index];
      const b = allPts[(best.index + 1) % n];
      for (let k = -4; k <= 4; k++) {
        const t = Math.min(0.98, Math.max(0.02, best.t + k / 96));
        const q = pointOnSegment(a, b, t);
        const dist = Math.hypot(q.x - lx, q.y - ly);
        if (dist < best.dist) best = { ...best, dist, t };
      }
    }

    // dividir el segmento en dos: si era curva, conserva la forma
    const a = allPts[best.index];
    const b = allPts[(best.index + 1) % n];
    const { mid, a2, b2 } = splitSegment(a, b, best.t);
    const pts = [...allPts];
    pts[best.index] = a2;
    pts[(best.index + 1) % n] = b2;
    pts.splice(best.index + 1, 0, mid);
    applyPathPoints(obj, pts);
    setSelectedNode(best.index + 1);
  }

  function deleteNode() {
    if (!nodeEditId || selectedNode == null) return;
    const obj = objects.find((o) => o.id === nodeEditId);
    const pts = obj ? pathPoints(obj) : null;
    if (!obj || !pts || pts.length <= 2) return;
    applyPathPoints(
      obj,
      pts.filter((_, i) => i !== selectedNode),
    );
    setSelectedNode(null);
  }

  /** Convierte el nodo elegido en curva: manejadores suaves según la dirección de sus vecinos. */
  function makeCurve() {
    const obj = nodeEditId ? objects.find((o) => o.id === nodeEditId) : undefined;
    const pts = obj ? pathPoints(obj) : null;
    if (!obj || !pts || selectedNode == null) return;
    const n = pts.length;
    const i = selectedNode;
    if (n < 2 || i >= n) return;
    const cur = pts[i];
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const abierto = obj.closed === false;
    const esPrimero = abierto && i === 0;
    const esUltimo = abierto && i === n - 1;
    const tx = esPrimero ? next.x - cur.x : esUltimo ? cur.x - prev.x : next.x - prev.x;
    const ty = esPrimero ? next.y - cur.y : esUltimo ? cur.y - prev.y : next.y - prev.y;
    const tl = Math.hypot(tx, ty) || 1;
    const ux = tx / tl;
    const uy = ty / tl;
    let dPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y) / 3;
    let dNext = Math.hypot(next.x - cur.x, next.y - cur.y) / 3;
    if (esPrimero) dPrev = dNext;
    if (esUltimo) dNext = dPrev;
    const updated: PathPoint = {
      x: cur.x,
      y: cur.y,
      c1x: round(cur.x - ux * dPrev),
      c1y: round(cur.y - uy * dPrev),
      c2x: round(cur.x + ux * dNext),
      c2y: round(cur.y + uy * dNext),
    };
    applyPathPoints(
      obj,
      pts.map((pt, j) => (j === i ? updated : pt)),
    );
  }

  /** Doble clic en un nodo: alterna entre curva y esquina. */
  function toggleNodeCurve() {
    const obj = nodeEditId ? objects.find((o) => o.id === nodeEditId) : undefined;
    const pts = obj ? pathPoints(obj) : null;
    if (!obj || !pts || selectedNode == null) return;
    const pt = pts[selectedNode];
    if (!pt) return;
    if (isCurveNode(pt)) makeCorner();
    else makeCurve();
  }

  /** Convierte el nodo elegido en esquina: quita los manejadores. */
  function makeCorner() {
    const obj = nodeEditId ? objects.find((o) => o.id === nodeEditId) : undefined;
    const pts = obj ? pathPoints(obj) : null;
    if (!obj || !pts || selectedNode == null) return;
    const cur = pts[selectedNode];
    if (!cur) return;
    const updated: PathPoint = { x: cur.x, y: cur.y };
    applyPathPoints(
      obj,
      pts.map((pt, j) => (j === selectedNode ? updated : pt)),
    );
  }

  function startHandleDrag(e: React.PointerEvent, obj: CanvasObject, index: number, side: "c1" | "c2") {
    const pts = pathPoints(obj);
    if (!pts || !pts[index]) return;
    e.preventDefault();
    e.stopPropagation();
    ensurePathPts(obj, pts);
    onGestureStart?.();
    setSelectedNode(index);
    setDragHandle({ id: obj.id, index, side, orig: pts[index] });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  /** Arrastra una manija; sin Alt la manija opuesta se refleja (curva suave). */
  function moveHandle(e: React.PointerEvent, obj: CanvasObject) {
    const pts = pathPoints(obj);
    if (!dragHandle || dragHandle.id !== obj.id || !pts) return;
    const p = toCanvas(e);
    const { sx, sy } = pathScale(obj);
    const lx = (p.x - obj.x) / sx;
    const ly = (p.y - obj.y) / sy;
    const orig = dragHandle.orig;
    const actualizada: PathPoint = { ...orig };
    if (dragHandle.side === "c2") {
      actualizada.c2x = round(lx);
      actualizada.c2y = round(ly);
      if (!e.altKey) {
        const largo =
          orig.c1x != null && orig.c1y != null
            ? Math.hypot(orig.c1x - orig.x, orig.c1y - orig.y)
            : Math.hypot(lx - orig.x, ly - orig.y);
        const dx = lx - orig.x;
        const dy = ly - orig.y;
        const d = Math.hypot(dx, dy) || 1;
        actualizada.c1x = round(orig.x - (dx / d) * largo);
        actualizada.c1y = round(orig.y - (dy / d) * largo);
      }
    } else {
      actualizada.c1x = round(lx);
      actualizada.c1y = round(ly);
      if (!e.altKey) {
        const largo =
          orig.c2x != null && orig.c2y != null
            ? Math.hypot(orig.c2x - orig.x, orig.c2y - orig.y)
            : Math.hypot(lx - orig.x, ly - orig.y);
        const dx = lx - orig.x;
        const dy = ly - orig.y;
        const d = Math.hypot(dx, dy) || 1;
        actualizada.c2x = round(orig.x - (dx / d) * largo);
        actualizada.c2y = round(orig.y - (dy / d) * largo);
      }
    }
    applyPathPoints(
      obj,
      pts.map((pt, i) => (i === dragHandle.index ? actualizada : pt)),
    );
  }

  function endHandleDrag(e: React.PointerEvent) {
    e.stopPropagation();
    setDragHandle(null);
    onGestureEnd?.();
  }

  /** Barra del modo nodos: tipo del nodo elegido y conversión esquina ↔ curva. */
  function nodeEditBar() {
    if (!nodeEditId) return null;
    const obj = objects.find((o) => o.id === nodeEditId);
    const pts = obj ? pathPoints(obj) : null;
    const total = pts?.length ?? 0;
    const cur = pts && selectedNode != null ? pts[selectedNode] : null;
    const curva = cur ? isCurveNode(cur) : false;
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
        <span>
          Editando nodos: arrastrá un punto para moverlo, clic sobre el trazo agrega uno, Supr borra el
          punto elegido y Esc o clic fuera sale.
        </span>
        <span className="rounded bg-white px-1.5 py-0.5 font-medium text-stone-700">
          {cur
            ? `Nodo ${(selectedNode ?? 0) + 1} de ${total} · ${curva ? "curva" : "esquina"}`
            : `${total} nodos`}
        </span>
        <button
          type="button"
          onClick={makeCurve}
          disabled={!cur || curva}
          title="Convertir el nodo en curva (manejadores suaves)"
          className="rounded border border-amber-300 px-2 py-0.5 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Curva
        </button>
        <button
          type="button"
          onClick={makeCorner}
          disabled={!cur || !curva}
          title="Convertir el nodo en esquina (sin manejadores)"
          className="rounded border border-amber-300 px-2 py-0.5 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Esquina
        </button>
        <button
          type="button"
          onClick={exitNodeEdit}
          className="ml-auto rounded border border-amber-300 px-2 py-0.5 text-xs hover:bg-amber-100"
        >
          Listo
        </button>
      </div>
    );
  }

  function canvasPointerDown(e: React.PointerEvent) {
    // Espacio + arrastrar (o botón central): desplazar el lienzo.
    if (spaceRef.current || tool === "hand" || e.button === 1) {
      e.preventDefault();
      const el = scrollRef.current;
      if (el) {
        panRef.current = {
          x: e.clientX,
          y: e.clientY,
          left: el.scrollLeft,
          top: el.scrollTop,
        };
        capturePointer(e.currentTarget as Element, e.pointerId);
      }
      return;
    }
    if (tool === "select") {
      exitNodeEdit();
      const p = toCanvas(e);
      setMarquee({
        x0: p.x,
        y0: p.y,
        x1: p.x,
        y1: p.y,
        additive: e.shiftKey,
        base: [...selectedIds],
      });
      if (!e.shiftKey) onSelect([]);
      capturePointer(e.currentTarget as Element, e.pointerId);
      return;
    }
    if (tool === "pen") {
      const p = toCanvas(e);
      if (penPoints.length >= 2) {
        const first = penPoints[0];
        const dist = Math.hypot(p.x - first.x, p.y - first.y);
        if (dist < 10 / scale) {
          finishPen(true);
          return;
        }
      }
      const index = penPoints.length;
      setPenPoints((pts) => [...pts, { x: p.x, y: p.y }]);
      setPenDrag({ index, startX: p.x, startY: p.y });
      setPenCursor(p);
      capturePointer(e.currentTarget as Element, e.pointerId);
      return;
    }
    const p = toCanvas(e);
    // Herramienta Imagen: el clic abre el selector y la foto aparece ahí.
    if (tool === "image") {
      imagePointRef.current = p;
      fileRef.current?.click();
      return;
    }
    // Reserva y botón se crean con un clic (tamaño estándar).
    if (tool === "button") {
      addButtonAt(p);
      setTool("select");
      return;
    }
    if (tool === "booking") {
      addBookingAt(p);
      setTool("select");
      return;
    }
    setCreating({ x: p.x, y: p.y, w: 0, h: 0 });
    capturePointer(e.currentTarget as Element, e.pointerId);
  }

  function canvasPointerMove(e: React.PointerEvent) {
    if (panRef.current) {
      const el = scrollRef.current;
      if (el) {
        el.scrollLeft = panRef.current.left - (e.clientX - panRef.current.x);
        el.scrollTop = panRef.current.top - (e.clientY - panRef.current.y);
      }
      return;
    }
    setCursor(toCanvas(e));
    if (marquee) {
      const p = toCanvas(e);
      const next = { ...marquee, x1: p.x, y1: p.y };
      setMarquee(next);
      const left = Math.min(next.x0, next.x1);
      const top = Math.min(next.y0, next.y1);
      const right = Math.max(next.x0, next.x1);
      const bottom = Math.max(next.y0, next.y1);
      const hits = objects
        .filter(
          (o) =>
            !o.locked &&
            !o.hidden &&
            o.x < right &&
            o.x + o.w > left &&
            o.y < bottom &&
            o.y + o.h > top,
        )
        .map((o) => o.id);
      onSelect(
        next.additive ? Array.from(new Set([...next.base, ...hits])) : hits,
      );
      return;
    }
    if (tool === "pen") {
      const p = toCanvas(e);
      setPenCursor(p);
      if (penDrag) {
        const dx = p.x - penDrag.startX;
        const dy = p.y - penDrag.startY;
        setPenPoints((pts) =>
          pts.map((pt, i) =>
            i === penDrag.index
              ? {
                  ...pt,
                  c2x: penDrag.startX + dx,
                  c2y: penDrag.startY + dy,
                  c1x: penDrag.startX - dx,
                  c1y: penDrag.startY - dy,
                }
              : pt,
          ),
        );
      }
      return;
    }
    if (creating) {
      const p = toCanvas(e);
      setCreating((c) => (c ? { ...c, w: p.x - c.x, h: p.y - c.y } : c));
    }
  }

  function canvasPointerUp() {
    if (panRef.current) {
      panRef.current = null;
      return;
    }
    if (marquee) {
      setMarquee(null);
      return;
    }
    if (tool === "pen") {
      setPenDrag(null);
      return;
    }
    if (creating) finishCreate();
  }

  /**
   * Barrita negra sobre la selección: arriba del objeto o, si no entra, abajo.
   * Vive fuera del bloque escalado para que su tamaño no dependa del zoom, y
   * se esconde mientras se arrastra, se redimensiona o se edita un trazo.
   */
  function selectionToolbar(): ReactNode {
    if (selectedIds.length !== 1) return null;
    if (tool !== "select" || drag || resize || marquee || nodeEditId) return null;
    const obj = objects.find((o) => o.id === selectedIds[0]);
    if (!obj) return null;
    const editorContent = renderSelectionToolbar?.(obj);
    const pts = obj.type === "path" && !obj.locked ? pathPoints(obj) : null;
    const pathButton = pts ? (
      <button
        type="button"
        onClick={() => enterNodeEdit(obj, selectedNode)}
        className="h-7 rounded px-2 text-xs hover:bg-white/15"
        title="Editar los puntos de anclaje del trazo"
      >
        Editar puntos
      </button>
    ) : null;
    const content = pathButton ? (
      <>
        {pathButton}
        {editorContent}
      </>
    ) : (
      editorContent
    );
    if (!content) return null;
    const bar = 40;
    const gap = 8;
    const topAbove = (RULER + obj.y) * scale - bar - gap;
    const top = topAbove >= 0 ? topAbove : (RULER + obj.y + obj.h) * scale + gap;
    // La barra queda siempre entera dentro del área visible del lienzo.
    const viewW = scrollRef.current?.clientWidth ?? 0;
    const desiredLeft = Math.max(4, (RULER + obj.x) * scale);
    const left = viewW > 0 ? Math.min(desiredLeft, Math.max(4, viewW - 348)) : desiredLeft;
    return (
      <div
        data-testid="selection-toolbar"
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute z-30 flex h-10 items-center gap-1 whitespace-nowrap rounded-lg bg-stone-900 px-1.5 text-xs text-white shadow-lg"
        style={{ left, top }}
      >
        {content}
      </div>
    );
  }

  const penPreview =
    penPoints.length > 0
      ? pathFromPoints(penPoints, false) +
        (penCursor && !penDrag ? ` L ${round(penCursor.x)} ${round(penCursor.y)}` : "")
      : "";

  const itemMenuHerr =
    "flex items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-white outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70";

  /** Marco común de la selección múltiple (Fase 2B): solo objetos elegibles. */
  const groupFrame = selectedIds.length > 1 ? selectionFrame(objects, selectedIds) : null;
  const hayGirados = elegiblesSeleccion().some((o) => rotationOf(o) !== 0);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Archivos para Imagen y Vector (los abre la barra flotante o el riel «Agregar»). */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            const at = imagePointRef.current ?? undefined;
            imagePointRef.current = null;
            addImage(f, at);
          }
          e.target.value = "";
        }}
      />
      <input
        ref={svgRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            const at = imagePointRef.current ?? undefined;
            imagePointRef.current = null;
            addImage(f, at);
          }
          e.target.value = "";
        }}
      />

      {nodeEditBar()}

      {/* lienzo con reglas */}
      <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} className="absolute inset-0 overflow-auto rounded-xl border border-stone-300 bg-stone-100 pb-20">
        <div style={{ position: "relative", width: (width + RULER) * scale, height: (height + RULER) * scale }}>
          {selectionToolbar()}
          <div style={{ position: "relative", width: width + RULER, height: height + RULER, transform: `scale(${scale})`, transformOrigin: "top left" }}>
            {/* regla superior */}
            <div
              className="absolute overflow-hidden bg-stone-200 text-stone-500"
              title="Arrastrá hacia el lienzo para crear una guía horizontal"
              onPointerDown={(e) => startGuide(e, "y")}
              onPointerMove={moveGuide}
              onPointerUp={endGuide}
              style={{
                top: 0,
                left: RULER,
                width,
                height: RULER,
                fontSize: 12,
                cursor: "row-resize",
                touchAction: "none",
              }}
            >
              {rulerTicks(width, unit).map((t) => (
                <span key={t.pos} style={{ position: "absolute", left: t.pos, top: 0 }}>
                  <span
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      width: 1,
                      height: t.major ? RULER : RULER / 2,
                      background: "#a8a29e",
                    }}
                  />
                  {t.label && (
                    <span style={{ position: "absolute", left: 3, top: 10, whiteSpace: "nowrap" }}>{t.label}</span>
                  )}
                </span>
              ))}
              {cursor && (
                <>
                  <span
                    style={{
                      position: "absolute",
                      left: cursor.x,
                      top: 0,
                      width: 1,
                      height: RULER,
                      background: "#0f766e",
                      pointerEvents: "none",
                    }}
                  />
                  <span
                    style={{
                      position: "absolute",
                      left: cursor.x + 2,
                      top: 1,
                      padding: "0 2px",
                      borderRadius: 2,
                      background: "#0f766e",
                      color: "#fff",
                      fontSize: 8,
                      lineHeight: "10px",
                      whiteSpace: "nowrap",
                      pointerEvents: "none",
                    }}
                  >
                    {unitValue(cursor.x, unit)}
                  </span>
                </>
              )}
            </div>
            {/* regla izquierda */}
            <div
              className="absolute overflow-hidden bg-stone-200 text-stone-500"
              title="Arrastrá hacia el lienzo para crear una guía vertical"
              onPointerDown={(e) => startGuide(e, "x")}
              onPointerMove={moveGuide}
              onPointerUp={endGuide}
              style={{
                top: RULER,
                left: 0,
                width: RULER,
                height,
                fontSize: 12,
                cursor: "col-resize",
                touchAction: "none",
              }}
            >
              {rulerTicks(height, unit).map((t) => (
                <span key={t.pos} style={{ position: "absolute", top: t.pos, left: 0 }}>
                  <span
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      height: 1,
                      width: t.major ? RULER : RULER / 2,
                      background: "#a8a29e",
                    }}
                  />
                  {t.label && (
                    <span
                      style={{
                        position: "absolute",
                        top: 3,
                        left: 3,
                        transform: "rotate(-90deg)",
                        transformOrigin: "left top",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {t.label}
                    </span>
                  )}
                </span>
              ))}
              {cursor && (
                <>
                  <span
                    style={{
                      position: "absolute",
                      top: cursor.y,
                      left: 0,
                      height: 1,
                      width: RULER,
                      background: "#0f766e",
                      pointerEvents: "none",
                    }}
                  />
                  <span
                    style={{
                      position: "absolute",
                      top: cursor.y + 2,
                      left: 1,
                      padding: "0 2px",
                      borderRadius: 2,
                      background: "#0f766e",
                      color: "#fff",
                      fontSize: 8,
                      lineHeight: "10px",
                      whiteSpace: "nowrap",
                      pointerEvents: "none",
                      transform: "rotate(-90deg)",
                      transformOrigin: "left top",
                    }}
                  >
                    {unitValue(cursor.y, unit)}
                  </span>
                </>
              )}
            </div>

            {/* área del lienzo */}
            <div
              ref={canvasRef}
              data-testid="canvas-area"
              onPointerDown={canvasPointerDown}
              onPointerMove={canvasPointerMove}
              onPointerUp={canvasPointerUp}
              onPointerLeave={() => setCursor(null)}
              style={{
                position: "absolute",
                top: RULER,
                left: RULER,
                width,
                height,
                backgroundColor: background,
                backgroundImage: "radial-gradient(circle, #00000010 1px, transparent 1px)",
                backgroundSize: "20px 20px",
                cursor: spaceHeld || tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair",
                touchAction: "none",
              }}
            >
              {objects.map((obj) => {
                if (obj.hidden) return null;
                const pts = pathPoints(obj);
                const showPoints =
                  !obj.locked &&
                  !!pts &&
                  pts.length > 0 &&
                  (nodeEditId === obj.id ||
                    (tool === "select" && selectedIds.length === 1 && selectedIds[0] === obj.id));
                return (
                <div
                  key={obj.id}
                  data-canvas-object={obj.type}
                  onPointerDown={(e) => startDrag(e, obj)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onClick={(e) => {
                    if (nodeEditId === obj.id) addNodeAt(e, obj);
                  }}
                  onDoubleClick={() => {
                    if (obj.groupId && aisladoVigente !== obj.id) {
                      setIsolatedId(obj.id);
                      onSelect([obj.id]);
                      return;
                    }
                    if (obj.type === "text") {
                      setEditingId(obj.id);
                    } else if (obj.type === "button") {
                      setEditingId(obj.id);
                    } else if (obj.type === "path") {
                      enterNodeEdit(obj);
                    }
                  }}
                  style={{
                    position: "absolute",
                    left: obj.x,
                    top: obj.y,
                    width: obj.w,
                    height: obj.h,
                    transform: rotationOf(obj) ? `rotate(${rotationOf(obj)}deg)` : undefined,
                    transformOrigin: "center",
                    cursor: tool === "select" ? (obj.locked ? "default" : "move") : "crosshair",
                    // un objeto bloqueado no recibe clics: se elige desde Capas
                    pointerEvents: tool === "select" && !obj.locked ? "auto" : "none",
                    outline: selectedIds.includes(obj.id)
                      ? obj.locked
                        ? "2px dashed #a8a29e"
                        : "2px solid #b98a2e"
                      : "1px solid transparent",
                    boxShadow: selectedIds.includes(obj.id) ? "0 0 0 1px #fff inset" : undefined,
                    userSelect: "none",
                  }}
                >
                  {obj.type === "text" ? (
                    editingId === obj.id ? (
                      <textarea
                        autoFocus
                        value={obj.text ?? ""}
                        onChange={(e) => update(obj.id, { text: e.target.value })}
                        onBlur={() => setEditingId(null)}
                        style={{
                          width: "100%",
                          height: "100%",
                          background: "transparent",
                          color: obj.color,
                          fontSize: obj.fontSize,
                          fontFamily: obj.fontFamily,
                          fontWeight: obj.bold ? 700 : 400,
                          textAlign: obj.align,
                          border: "none",
                          outline: "1px dashed #b98a2e",
                          resize: "none",
                          lineHeight: 1.2,
                          padding: 0,
                          touchAction: "none",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          display: "flex",
                          alignItems: "center",
                          color: obj.color,
                          fontSize: obj.fontSize,
                          fontFamily: obj.fontFamily,
                          fontWeight: obj.bold ? 700 : 400,
                          textAlign: obj.align,
                          justifyContent:
                            obj.align === "center" ? "center" : obj.align === "right" ? "flex-end" : "flex-start",
                          lineHeight: 1.2,
                          whiteSpace: "pre-wrap",
                          overflow: "hidden",
                          pointerEvents: "none",
                        }}
                      >
                        {obj.text || " "}
                      </div>
                    )
                  ) : obj.type === "carousel" ? (
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        height: "100%",
                        overflow: "hidden",
                        borderRadius: 8,
                        background: "#1c1917",
                        pointerEvents: "none",
                      }}
                    >
                      {obj.images?.[0]?.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={obj.images[0].url}
                          alt={obj.images[0].alt ?? ""}
                          draggable={false}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : null}
                      <span
                        style={{
                          position: "absolute",
                          left: 8,
                          bottom: 8,
                          borderRadius: 9999,
                          background: "rgba(0,0,0,0.65)",
                          color: "#ffffff",
                          padding: "2px 8px",
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        <SiteIcon name="carousel" className="mr-1 inline h-4 w-4 align-[-3px]" />
                        Carrusel · {obj.images?.length ?? 0} fotos ·{" "}
                        {carouselStyleLabel(obj.carouselStyle)}
                      </span>
                    </div>
                  ) : obj.type === "booking" ? (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexDirection: "column",
                        gap: 4,
                        border: "1px dashed #b98a2e",
                        borderRadius: 8,
                        background: "rgba(185,138,46,0.08)",
                        color: "#9c7226",
                        fontSize: 14,
                        fontWeight: 600,
                        pointerEvents: "none",
                      }}
                    >
                      <span className="inline-flex items-center gap-1">
                        <SiteIcon name="calendar" className="h-4 w-4" /> Reservas
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 400 }}>disponibilidad y reserva</span>
                    </div>
                  ) : obj.type === "shape" ? (
                    obj.shape === "line" ? (
                      <svg
                        width="100%"
                        height="100%"
                        preserveAspectRatio="none"
                        style={{ display: "block", overflow: "visible", pointerEvents: "none" }}
                      >
                        <line
                          x1="0"
                          y1="50%"
                          x2="100%"
                          y2="50%"
                          stroke={obj.stroke ?? "#134e48"}
                          strokeWidth={obj.strokeWidth ?? 3}
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          background: obj.fill && obj.fill !== "none" ? obj.fill : "transparent",
                          border: obj.stroke && obj.stroke !== "none" ? `${obj.strokeWidth ?? 1}px solid ${obj.stroke}` : "none",
                          borderRadius: obj.shape === "ellipse" ? "50%" : (obj.radius ?? 0),
                          boxSizing: "border-box",
                          pointerEvents: "none",
                        }}
                      />
                    )
                  ) : obj.type === "path" ? (
                    <svg
                      width="100%"
                      height="100%"
                      viewBox={`0 0 ${obj.baseW ?? obj.w} ${obj.baseH ?? obj.h}`}
                      preserveAspectRatio="none"
                      style={{ display: "block", overflow: "visible", pointerEvents: "none" }}
                    >
                      <path
                        d={obj.d ?? ""}
                        fill={obj.fill && obj.fill !== "none" ? obj.fill : "none"}
                        stroke={obj.stroke && obj.stroke !== "none" ? obj.stroke : "none"}
                        strokeWidth={obj.strokeWidth ?? 2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  ) : obj.type === "video" ? (
                    (() => {
                      const ref = videoRefOf(obj);
                      const thumb = ref ? videoThumbnailUrl(ref) : null;
                      return (
                        <div
                          data-testid="video-cover-editor"
                          style={{
                            width: "100%",
                            height: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: "#111827",
                            borderRadius: 12,
                            overflow: "hidden",
                            position: "relative",
                            pointerEvents: "none",
                          }}
                        >
                          {thumb && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt={obj.alt ?? ""}
                              style={{
                                position: "absolute",
                                inset: 0,
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                                opacity: 0.85,
                              }}
                            />
                          )}
                          <span
                            aria-hidden="true"
                            style={{
                              position: "relative",
                              width: 44,
                              height: 44,
                              borderRadius: 9999,
                              background: "rgba(17, 24, 39, 0.82)",
                              color: "#fff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 16,
                            }}
                          >
                            <SiteIcon name="video" className="h-6 w-6" />
                          </span>
                          <span
                            style={{
                              position: "absolute",
                              left: 10,
                              bottom: 8,
                              color: "#fff",
                              fontSize: 12,
                              fontWeight: 600,
                              textShadow: "0 1px 4px rgba(0,0,0,0.7)",
                            }}
                          >
                            {ref
                              ? ref.provider === "youtube"
                                ? "YouTube"
                                : "Vimeo"
                              : "Pegá un enlace de YouTube o Vimeo"}
                          </span>
                        </div>
                      );
                    })()
                  ) : obj.type === "button" ? (
                    editingId === obj.id ? (
                      <textarea
                        autoFocus
                        value={obj.label ?? ""}
                        onChange={(e) => update(obj.id, { label: e.target.value })}
                        onBlur={() => setEditingId(null)}
                        style={{
                          width: "100%",
                          height: "100%",
                          ...buttonPaint(obj, primaryColor),
                          fontSize: obj.fontSize ?? 18,
                          fontWeight: obj.bold ? 700 : 500,
                          textAlign: "center",
                          outline: "1px dashed #b98a2e",
                          resize: "none",
                          borderRadius: obj.radius ?? 10,
                          lineHeight: 1.2,
                          padding: "8px 12px",
                          boxSizing: "border-box",
                          touchAction: "none",
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          ...buttonPaint(obj, primaryColor),
                          fontSize: obj.fontSize ?? 18,
                          fontWeight: obj.bold ? 700 : 500,
                          borderRadius: obj.radius ?? 10,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          padding: "0 12px",
                          boxSizing: "border-box",
                          pointerEvents: "none",
                        }}
                      >
                        {obj.label?.trim() || "Reservar"}
                      </div>
                    )
                  ) : obj.placeholder ? (
                    <div
                      data-testid="photo-placeholder"
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        background: "#e8e2d4",
                        border: "2px dashed #b98a2e",
                        borderRadius: obj.radius ?? 0,
                        color: "#8a6520",
                        padding: 12,
                        textAlign: "center",
                        pointerEvents: "none",
                        boxSizing: "border-box",
                      }}
                    >
                      <span aria-hidden="true" style={{ lineHeight: 1, display: "inline-flex" }}>
                        <SiteIcon name="image" className="h-7 w-7" />
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>
                        {obj.alt?.trim() || "Foto por cargar"}
                      </span>
                      <span style={{ fontSize: 12, opacity: 0.75 }}>Falta tu foto</span>
                    </div>
                  ) : obj.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={obj.url}
                      alt={obj.alt ?? ""}
                      draggable={false}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: imageFit(obj),
                        borderRadius: obj.radius ?? 0,
                        pointerEvents: "none",
                      }}
                    />
                  ) : null}

                  {showPoints && pts && (
                    <svg
                      width="100%"
                      height="100%"
                      style={{
                        position: "absolute",
                        inset: 0,
                        overflow: "visible",
                        pointerEvents: "none",
                      }}
                    >
                      {(() => {
                        const idx = selectedNode;
                        if (idx == null || !pts) return null;
                        const pt = pts[idx];
                        if (!pt) return null;
                        const { sx, sy } = pathScale(obj);
                        const nx = pt.x * sx;
                        const ny = pt.y * sy;
                        const c1 =
                          pt.c1x != null && pt.c1y != null ? { x: pt.c1x * sx, y: pt.c1y * sy } : null;
                        const c2 =
                          pt.c2x != null && pt.c2y != null ? { x: pt.c2x * sx, y: pt.c2y * sy } : null;
                        const lado = 7 / scale;
                        const manija = (h: { x: number; y: number }, side: "c1" | "c2") => (
                          <>
                            <line
                              x1={nx}
                              y1={ny}
                              x2={h.x}
                              y2={h.y}
                              stroke="#0ea5e9"
                              strokeWidth={1 / scale}
                            />
                            <rect
                              x={h.x - lado / 2}
                              y={h.y - lado / 2}
                              width={lado}
                              height={lado}
                              fill="#ffffff"
                              stroke="#0ea5e9"
                              strokeWidth={1.5 / scale}
                              style={{ cursor: "pointer", pointerEvents: "all" }}
                              onPointerDown={(e) => startHandleDrag(e, obj, idx, side)}
                              onPointerMove={(e) => moveHandle(e, obj)}
                              onPointerUp={endHandleDrag}
                              onPointerCancel={endHandleDrag}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <title>Arrastrá la manija (Alt para moverla sola)</title>
                            </rect>
                          </>
                        );
                        return (
                          <>
                            {c1 && manija(c1, "c1")}
                            {c2 && manija(c2, "c2")}
                          </>
                        );
                      })()}
                      {(pts ?? []).map((pt, i) => {
                        const { sx, sy } = pathScale(obj);
                        return (
                          <circle
                            key={i}
                            data-testid="path-node"
                            data-node-index={i}
                            cx={pt.x * sx}
                            cy={pt.y * sy}
                            r={4 / scale}
                            fill={selectedNode === i ? "#b98a2e" : "#ffffff"}
                            stroke="#b98a2e"
                            strokeWidth={1.5 / scale}
                            style={{ cursor: "move", pointerEvents: "all" }}
                            onPointerDown={(e) => startNodeDrag(e, obj, i)}
                            onPointerMove={(e) => moveNode(e, obj)}
                            onPointerUp={endNodeDrag}
                            onPointerCancel={endNodeDrag}
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              toggleNodeCurve();
                            }}
                          />
                        );
                      })}
                    </svg>
                  )}

                  {selectedIds.length === 1 && selectedIds[0] === obj.id && !obj.locked && nodeEditId !== obj.id && (
                    <>
                      <div
                        style={{
                          position: "absolute",
                          left: "50%",
                          top: -12,
                          width: 1,
                          height: 12,
                          background: "#b98a2e",
                          transform: "translateX(-50%)",
                        }}
                      />
                      <div
                        data-testid="rotation-handle"
                        title="Girar (Mayús = pasos de 15° · doble clic vuelve a 0°)"
                        onPointerDown={(e) => startRotate(e, obj)}
                        onPointerMove={(e) => moveRotate(e, obj)}
                        onPointerUp={endRotate}
                        onPointerCancel={endRotate}
                        onDoubleClick={(e) => resetRotation(e, obj)}
                        style={{
                          position: "absolute",
                          left: "50%",
                          top: -28,
                          width: 16,
                          height: 16,
                          borderRadius: 9999,
                          background: "#fff",
                          border: "1.5px solid #b98a2e",
                          cursor: "grab",
                          zIndex: 6,
                          transform: "translateX(-50%)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          touchAction: "none",
                        }}
                      >
                        <span
                          style={{
                            lineHeight: 1,
                            color: "#b98a2e",
                            transform: `rotate(${-rotationOf(obj)}deg)`,
                          }}
                        >
                          <SiteIcon name="rotate" className="h-4 w-4" />
                        </span>
                      </div>
                      {RESIZE_HANDLES.map((h) => (
                        <div
                          key={h.handle}
                          data-resize-handle={h.handle}
                          onPointerDown={(e) => startResize(e, obj, h.handle)}
                          onPointerMove={moveResize}
                          onPointerUp={endResize}
                          onPointerCancel={endResize}
                          style={{
                            position: "absolute",
                            left: h.left,
                            top: h.top,
                            width: 10,
                            height: 10,
                            background: "#fff",
                            border: "1px solid #b98a2e",
                            borderRadius: 2,
                            cursor: h.cursor,
                            zIndex: 5,
                            touchAction: "none",
                          }}
                        />
                      ))}
                    </>
                  )}

                  {obj.link && (
                    <span
                      data-object-link-indicator={obj.id}
                      title={`Tiene enlace: ${obj.link.action}`}
                      style={{
                        position: "absolute",
                        top: -9,
                        right: -9,
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        background: "#0ea5e9",
                        color: "#fff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        pointerEvents: "none",
                        zIndex: 6,
                      }}
                    >
                      <SiteIcon name="chain" className="h-3 w-3" />
                    </span>
                  )}
                </div>
                );
              })}

              {/* marco común de la selección múltiple (Fase 2B) */}
              {groupFrame && (
                <div
                  data-selection-frame
                  data-testid="selection-frame"
                  style={{
                    position: "absolute",
                    left: groupFrame.x,
                    top: groupFrame.y,
                    width: groupFrame.w,
                    height: groupFrame.h,
                    border: "1.5px dashed #b98a2e",
                    pointerEvents: "none",
                    zIndex: 7,
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: -12,
                      width: 1,
                      height: 12,
                      background: "#b98a2e",
                      transform: "translateX(-50%)",
                    }}
                  />
                  <div
                    data-testid="group-rotation-handle"
                    title="Girar (Mayús = pasos de 15°)"
                    onPointerDown={(e) => startRotateGroup(e)}
                    onPointerMove={(e) => moveRotateGroup(e)}
                    onPointerUp={endRotateGroup}
                    onPointerCancel={endRotateGroup}
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: -28,
                      width: 16,
                      height: 16,
                      borderRadius: 9999,
                      background: "#fff",
                      border: "1.5px solid #b98a2e",
                      cursor: "grab",
                      zIndex: 6,
                      transform: "translateX(-50%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      touchAction: "none",
                      pointerEvents: "auto",
                    }}
                  >
                    <SiteIcon name="rotate" className="h-4 w-4" />
                  </div>
                  {RESIZE_HANDLES.filter((h) => !hayGirados || h.handle.length === 2).map((h) => (
                    <div
                      key={h.handle}
                      data-resize-handle={h.handle}
                      data-testid="group-resize-handle"
                      onPointerDown={(e) => startResizeGroup(e, h.handle)}
                      onPointerMove={(e) => moveResizeGroup(e)}
                      onPointerUp={endResizeGroup}
                      onPointerCancel={endResizeGroup}
                      style={{
                        position: "absolute",
                        left: h.left,
                        top: h.top,
                        width: 10,
                        height: 10,
                        background: "#fff",
                        border: "1px solid #b98a2e",
                        borderRadius: 2,
                        cursor: h.cursor,
                        zIndex: 5,
                        touchAction: "none",
                        pointerEvents: "auto",
                      }}
                    />
                  ))}
                </div>
              )}

              {/* vista previa de selección por área */}
              {marquee && (
                <div
                  data-testid="marquee"
                  style={{
                    position: "absolute",
                    left: Math.min(marquee.x0, marquee.x1),
                    top: Math.min(marquee.y0, marquee.y1),
                    width: Math.abs(marquee.x1 - marquee.x0),
                    height: Math.abs(marquee.y1 - marquee.y0),
                    border: "1px solid #0ea5e9",
                    background: "rgba(14,165,233,0.10)",
                    pointerEvents: "none",
                  }}
                />
              )}

              {/* vista previa al crear (arrastre) */}
              {creating && (
                <div
                  style={{
                    position: "absolute",
                    left: Math.min(creating.x, creating.x + creating.w),
                    top: Math.min(creating.y, creating.y + creating.h),
                    width: Math.abs(creating.w),
                    height: Math.abs(creating.h),
                    border: "1px dashed #134e48",
                    background: "rgba(19,78,72,0.08)",
                    pointerEvents: "none",
                  }}
                />
              )}

              {/* vista previa de la pluma */}
              {tool === "pen" && penPoints.length > 0 && (
                <svg
                  width={width}
                  height={height}
                  style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "visible" }}
                >
                  <path
                    d={penPreview}
                    fill="none"
                    stroke="#e11d48"
                    strokeWidth={1.5 / scale}
                    strokeDasharray={`${4 / scale} ${3 / scale}`}
                  />
                  {penPoints.map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={3 / scale}
                      fill="#fff"
                      stroke="#e11d48"
                      strokeWidth={1.5 / scale}
                    />
                  ))}
                </svg>
              )}

              {/* guías manuales (arrastradas desde las reglas) */}
              {guidesV.map((gx, i) => (
                <div
                  key={`gv-${i}`}
                  title={`Guía en ${unitValue(gx, unit)} · doble clic para quitarla`}
                  onDoubleClick={() => setGuidesV((g) => g.filter((_, j) => j !== i))}
                  style={{
                    position: "absolute",
                    left: gx - 3,
                    top: 0,
                    width: 7,
                    height: "100%",
                    cursor: "col-resize",
                    zIndex: 9,
                  }}
                >
                  <div style={{ width: 1, height: "100%", marginLeft: 3, background: "#0ea5e9" }} />
                </div>
              ))}
              {guidesH.map((gy, i) => (
                <div
                  key={`gh-${i}`}
                  title={`Guía en ${unitValue(gy, unit)} · doble clic para quitarla`}
                  onDoubleClick={() => setGuidesH((g) => g.filter((_, j) => j !== i))}
                  style={{
                    position: "absolute",
                    top: gy - 3,
                    left: 0,
                    height: 7,
                    width: "100%",
                    cursor: "row-resize",
                    zIndex: 9,
                  }}
                >
                  <div style={{ height: 1, width: "100%", marginTop: 3, background: "#0ea5e9" }} />
                </div>
              ))}
              {draftGuide && (
                <>
                  <div
                    style={
                      draftGuide.axis === "x"
                        ? {
                            position: "absolute",
                            left: draftGuide.pos,
                            top: 0,
                            width: 1,
                            height: "100%",
                            background: "#0ea5e9",
                            pointerEvents: "none",
                            zIndex: 12,
                          }
                        : {
                            position: "absolute",
                            top: draftGuide.pos,
                            left: 0,
                            height: 1,
                            width: "100%",
                            background: "#0ea5e9",
                            pointerEvents: "none",
                            zIndex: 12,
                          }
                    }
                  />
                  <span
                    style={{
                      position: "absolute",
                      left: draftGuide.axis === "x" ? draftGuide.pos + 4 : 4,
                      top: draftGuide.axis === "x" ? 4 : draftGuide.pos + 4,
                      padding: "0 3px",
                      borderRadius: 2,
                      background: "#0284c7",
                      color: "#fff",
                      fontSize: 12,
                      lineHeight: "16px",
                      whiteSpace: "nowrap",
                      pointerEvents: "none",
                      zIndex: 13,
                    }}
                  >
                    {unitValue(draftGuide.pos, unit)}
                  </span>
                </>
              )}

              {/* guías de alineación */}
              {guides.map((g, i) =>
                g.axis === "x" ? (
                  <div
                    key={`x-${i}`}
                    style={{ position: "absolute", left: g.pos, top: 0, width: 1, height: "100%", background: "#e11d48", pointerEvents: "none", zIndex: 10 }}
                  />
                ) : (
                  <div
                    key={`y-${i}`}
                    style={{ position: "absolute", top: g.pos, left: 0, height: 1, width: "100%", background: "#e11d48", pointerEvents: "none", zIndex: 10 }}
                  />
                ),
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Barra flotante de herramientas (abajo al centro) */}
      <div
        className="@container pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center gap-2"
        style={leftInset ? { paddingLeft: leftInset + 12 } : undefined}
      >
      {tool !== "select" && tool !== "hand" && (
          <div className="pointer-events-auto flex max-w-[560px] flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 shadow">
            {tool === "text" && <span>Hacé clic o arrastrá en el lienzo para ubicar la caja de texto.</span>}
            {tool === "shape" && <span>Hacé clic o arrastrá en el lienzo para dibujar la forma.</span>}
            {tool === "pen" && (
              <span>Clic para agregar puntos; arrastrá desde un punto para curvar. Enter termina y deja el trazo en edición de nodos, Esc cancela.</span>
            )}
            {tool === "pen" && penPoints.length >= 2 && (
              <button
                type="button"
                onClick={() => finishPen(false)}
                className="rounded bg-brand-800 px-2 py-0.5 text-xs font-medium text-white hover:bg-brand-700"
              >
                Terminar trazo
              </button>
            )}
            <button type="button" onClick={cancelTool} className="ml-auto rounded border border-amber-300 px-2 py-0.5 text-xs hover:bg-amber-100">
              Cancelar
            </button>
          </div>
        )}

        <div
          role="toolbar"
          aria-label="Herramientas del lienzo"
          className="pointer-events-auto flex items-center gap-0.5 rounded-[14px] border border-transparent bg-[#16181D] p-1 shadow-lg"
        >
          {(
            [
              ["select", "select", "Mover", "V"],
              ["hand", "hand", "Mano", "H"],
              ["text", "text", "Texto", "T"],
            ] as Array<[Tool, SiteIconName, string, string]>
          ).map(([value, icon, label, key]) => (
            <button
              key={value}
              type="button"
              onClick={() => chooseTool(value)}
              aria-label={label}
              aria-pressed={tool === value}
              title={`${label} (${key})`}
              className={`grid h-9 min-w-9 place-items-center @max-[480px]:h-8 @max-[480px]:min-w-8 rounded-lg px-2 @max-[480px]:px-1 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                tool === value
                  ? "bg-[var(--sit-accent,#134E48)] text-white"
                  : "text-white hover:bg-white/10"
              }`}
            >
              <SiteIcon name={icon} className="h-5 w-5" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Imagen"
            title="Imagen: elegí un archivo (I para ubicarla con un clic)"
            className={`grid h-9 min-w-9 place-items-center @max-[480px]:h-8 @max-[480px]:min-w-8 rounded-lg px-2 @max-[480px]:px-1 outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
              tool === "image"
                ? "bg-[var(--sit-accent,#134E48)] text-white"
                : "text-white hover:bg-white/10"
            }`}
          >
            <SiteIcon name="image" className="h-5 w-5" />
          </button>
          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => chooseTool("shape", shapeKind)}
              aria-label="Forma"
              aria-pressed={tool === "shape"}
              title="Forma (R)"
              className={`grid h-9 min-w-9 place-items-center @max-[480px]:h-8 @max-[480px]:min-w-8 rounded-l-lg px-2 outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                tool === "shape"
                  ? "bg-[var(--sit-accent,#134E48)] text-white"
                  : "text-white hover:bg-white/10"
              }`}
            >
              <SiteIcon
                name={shapeKind === "ellipse" ? "ellipse" : shapeKind === "line" ? "line" : "rect"}
                className="h-5 w-5"
              />
            </button>
            <details ref={shapeMenuRef} className="relative">
              <summary
                aria-label="Tipo de forma"
                title="Elegir forma"
                className="grid h-9 w-6 cursor-pointer @max-[480px]:h-8 @max-[480px]:w-5 list-none place-items-center rounded-r-lg text-white/70 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70 [&::-webkit-details-marker]:hidden"
              >
                <SiteIcon name="chevronDown" className="h-4 w-4" />
              </summary>
              <div
                role="menu"
                aria-label="Tipo de forma"
                className="absolute right-0 bottom-10 z-30 w-44 rounded-[12px] bg-[#16181D] p-1 text-xs text-white shadow-xl"
              >
                {(
                  [
                    ["rect", "rect", "Rectángulo"],
                    ["ellipse", "ellipse", "Elipse"],
                    ["line", "line", "Línea"],
                  ] as Array<[ShapeKind, SiteIconName, string]>
                ).map(([kind, icon, label]) => (
                  <button
                    key={kind}
                    type="button"
                    role="menuitemradio"
                    aria-checked={shapeKind === kind}
                    onClick={() => {
                      chooseTool("shape", kind);
                      shapeMenuRef.current?.removeAttribute("open");
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70"
                  >
                    <SiteIcon name={icon} className="h-5 w-5" />
                    {label}
                  </button>
                ))}
              </div>
            </details>
          </div>
          <button
            type="button"
            onClick={() => chooseTool("pen")}
            aria-label="Pluma"
            aria-pressed={tool === "pen"}
            title="Pluma: dibujá un trazo (P)"
            className={`grid h-9 min-w-9 place-items-center @max-[480px]:h-8 @max-[480px]:min-w-8 rounded-lg px-2 @max-[480px]:px-1 outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
              tool === "pen"
                ? "bg-[var(--sit-accent,#134E48)] text-white"
                : "text-white hover:bg-white/10"
            }`}
          >
            <SiteIcon name="pen" className="h-5 w-5" />
          </button>
          <span className="mx-1 h-5 w-px bg-white/20 @max-[480px]:hidden" />
          <button
            type="button"
            onClick={() => setSnapGrid((v) => !v)}
            aria-label="Rejilla"
            aria-pressed={snapGrid}
            title="Ajustar a la rejilla de 20 px"
            className={`grid h-9 min-w-9 place-items-center @max-[480px]:h-8 @max-[480px]:min-w-8 rounded-lg px-2 @max-[480px]:px-1 outline-none focus-visible:ring-2 focus-visible:ring-white/70 @max-[480px]:hidden ${
              snapGrid
                ? "bg-[var(--sit-accent,#134E48)] text-white"
                : "text-white hover:bg-white/10"
            }`}
          >
            <SiteIcon name="grid" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setUnit((u) => (u === "px" ? "cm" : "px"))}
            aria-label={`Unidad de las reglas: ${unit}`}
            title="Unidad de las reglas y de las guías (el lienzo se guarda en px)"
            className="h-9 rounded-lg px-2 text-xs text-white/80 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70 @max-[480px]:hidden"
          >
            {unit}
          </button>
          {(guidesV.length > 0 || guidesH.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setGuidesV([]);
                setGuidesH([]);
              }}
              className="h-9 rounded-lg px-2 text-xs text-amber-200 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70 @max-[480px]:hidden"
              title="Quitar todas las guías manuales"
            >
              <span className="inline-flex items-center gap-1">
                Guías ({guidesV.length + guidesH.length})
                <SiteIcon name="close" className="h-3.5 w-3.5" />
              </span>
            </button>
          )}
          <div className="relative hidden @max-[480px]:block">
            <button
              type="button"
              aria-expanded={toolsMasAbierto}
              aria-haspopup="menu"
              onClick={() => setToolsMasAbierto((v) => !v)}
              className="flex h-9 items-center gap-0.5 rounded-lg px-2 text-xs font-semibold text-white outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70"
            >
              Más
              <SiteIcon name="chevronDown" className="h-4 w-4" />
            </button>
            {toolsMasAbierto && (
              <>
                <button
                  type="button"
                  aria-hidden="true"
                  tabIndex={-1}
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setToolsMasAbierto(false)}
                />
                <div
                  role="menu"
                  aria-label="Más herramientas"
                  className="absolute right-0 bottom-full z-50 mb-1 flex w-52 flex-col gap-0.5 rounded-[12px] bg-[#16181D] p-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={snapGrid}
                    onClick={() => {
                      setSnapGrid((v) => !v);
                      setToolsMasAbierto(false);
                    }}
                    className={itemMenuHerr}
                  >
                    <SiteIcon name="grid" className="h-4 w-4" /> Rejilla{snapGrid ? " (activada)" : ""}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUnit((u) => (u === "px" ? "cm" : "px"));
                      setToolsMasAbierto(false);
                    }}
                    className={itemMenuHerr}
                  >
                    Unidad: {unit}
                  </button>
                  {(guidesV.length > 0 || guidesH.length > 0) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setGuidesV([]);
                        setGuidesH([]);
                        setToolsMasAbierto(false);
                      }}
                      className={itemMenuHerr}
                    >
                      <SiteIcon name="close" className="h-4 w-4" /> Quitar guías (
                      {guidesV.length + guidesH.length})
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
