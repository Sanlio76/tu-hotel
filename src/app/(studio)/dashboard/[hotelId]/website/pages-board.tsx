"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { SiteVisual } from "@/components/site-visual";
import {
  boardFrames,
  clampBoardZoom,
  fitBoard,
  visibleFrameSlugs,
} from "@/lib/website-board";
import type { PageBoardPosition, WebsitePage } from "@/lib/website-model";

/**
 * Vista general de páginas del editor (Paquete 17, A1–A2): todas las páginas
 * del sitio en un lienzo infinito, como en Figma. Cada página es un marco con
 * su nombre arriba y su contenido real en miniatura (el mismo `SiteVisual` del
 * sitio público, sin interacción). Solo presenta y avisa: los cambios de datos
 * (mover un marco) los guarda el editor, que es dueño del historial.
 */

/** Con más páginas que esto, solo se dibujan en miniatura las que están en pantalla. */
const VIRTUALIZE_AFTER = 8;
const LABEL_HEIGHT = 22;

type View = { zoom: number; x: number; y: number };

type FrameDrag = {
  slug: string;
  pointerId: number;
  startX: number;
  startY: number;
  origin: PageBoardPosition;
  moved: boolean;
};

type PanDrag = { pointerId: number; startX: number; startY: number; origin: View };

/** Marcador del widget de reserva dentro de la miniatura (el real no se monta acá). */
const BOOKING_PLACEHOLDER = (
  <div className="flex h-full w-full items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-white/80 text-2xl font-medium text-stone-400">
    Reserva
  </div>
);

export function PagesBoard({
  pages,
  activeIndex,
  sitePath,
  onSelect,
  onOpen,
  onMovePage,
}: {
  pages: WebsitePage[];
  /** Página seleccionada en la vista general (la misma que se edita). */
  activeIndex: number;
  sitePath: string;
  onSelect: (index: number) => void;
  /** Entrar a editar la página (doble clic o Enter). */
  onOpen: (index: number) => void;
  /** Guardar la nueva posición de un marco (un paso de deshacer). */
  onMovePage: (slug: string, position: PageBoardPosition) => void;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const [drag, setDrag] = useState<{ slug: string; position: PageBoardPosition } | null>(null);
  const frameDrag = useRef<FrameDrag | null>(null);
  /** El usuario movió o hizo zoom: desde ahí no se vuelve a ajustar solo. */
  const userMovedView = useRef(false);
  const panDrag = useRef<PanDrag | null>(null);

  const homeSlug = pages[0]?.slug;
  const frames = useMemo(() => boardFrames(pages), [pages]);

  // Tamaño del visor (para «Ajustar» y para saber qué marcos se ven).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fit = useCallback(() => {
    if (size.w === 0 || size.h === 0) return;
    setView(fitBoard([...frames.values()], size));
  }, [frames, size]);

  // Todas las páginas a la vista al abrir y cada vez que cambia el tamaño del
  // visor (el primer tamaño medido puede ser provisorio mientras se arma la
  // pantalla), hasta que el usuario mueva o haga zoom por su cuenta.
  // Solo depende del tamaño: mover un marco no reacomoda la vista.
  const fitRef = useRef(fit);
  useEffect(() => {
    fitRef.current = fit;
  }, [fit]);
  useEffect(() => {
    if (userMovedView.current || size.w === 0 || size.h === 0) return;
    // En un frame aparte, para no encadenar renders durante el montaje.
    const raf = window.requestAnimationFrame(() => fitRef.current());
    return () => window.cancelAnimationFrame(raf);
  }, [size]);

  // Barra espaciadora sostenida: arrastrar mueve el lienzo.
  useEffect(() => {
    function isField(target: EventTarget | null) {
      const el = target as HTMLElement | null;
      const tag = el?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(el?.isContentEditable);
    }
    function onDown(event: KeyboardEvent) {
      if (event.code !== "Space" || isField(event.target)) return;
      event.preventDefault();
      setSpaceHeld(true);
    }
    function onUp(event: KeyboardEvent) {
      if (event.code === "Space") setSpaceHeld(false);
    }
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, []);

  // Rueda: desplaza; con Ctrl (o pellizco en el touchpad) hace zoom hacia el cursor.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      userMovedView.current = true;
      const rect = el!.getBoundingClientRect();
      setView((current) => {
        if (!current) return current;
        if (event.ctrlKey || event.metaKey) {
          const zoom = clampBoardZoom(current.zoom * (event.deltaY < 0 ? 1.12 : 1 / 1.12));
          const px = event.clientX - rect.left;
          const py = event.clientY - rect.top;
          const k = zoom / current.zoom;
          return { zoom, x: px - (px - current.x) * k, y: py - (py - current.y) * k };
        }
        const dx = event.shiftKey ? event.deltaY : event.deltaX;
        const dy = event.shiftKey ? 0 : event.deltaY;
        return { ...current, x: current.x - dx, y: current.y - dy };
      });
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function zoomAroundCenter(factor: number) {
    userMovedView.current = true;
    setView((current) => {
      if (!current) return current;
      const zoom = clampBoardZoom(current.zoom * factor);
      const k = zoom / current.zoom;
      const cx = size.w / 2;
      const cy = size.h / 2;
      return { zoom, x: cx - (cx - current.x) * k, y: cy - (cy - current.y) * k };
    });
  }

  // --- Desplazamiento del lienzo (espacio + arrastre o botón del medio) -------
  function onViewportPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!view) return;
    const pan = event.button === 1 || (event.button === 0 && spaceHeld);
    if (!pan) return;
    event.preventDefault();
    userMovedView.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    panDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: view,
    };
    setPanning(true);
  }

  function onViewportPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const pan = panDrag.current;
    if (pan && pan.pointerId === event.pointerId) {
      setView({
        ...pan.origin,
        x: pan.origin.x + event.clientX - pan.startX,
        y: pan.origin.y + event.clientY - pan.startY,
      });
      return;
    }
    const fd = frameDrag.current;
    if (fd && fd.pointerId === event.pointerId && view) {
      const dx = (event.clientX - fd.startX) / view.zoom;
      const dy = (event.clientY - fd.startY) / view.zoom;
      if (!fd.moved && Math.hypot(event.clientX - fd.startX, event.clientY - fd.startY) < 3) return;
      fd.moved = true;
      setDrag({ slug: fd.slug, position: { x: fd.origin.x + dx, y: fd.origin.y + dy } });
    }
  }

  function onViewportPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (panDrag.current?.pointerId === event.pointerId) {
      panDrag.current = null;
      setPanning(false);
      return;
    }
    const fd = frameDrag.current;
    if (fd && fd.pointerId === event.pointerId) {
      frameDrag.current = null;
      if (fd.moved && drag) onMovePage(fd.slug, drag.position);
      setDrag(null);
    }
  }

  // --- Mover un marco arrastrando su nombre -----------------------------------
  function onLabelPointerDown(event: React.PointerEvent<HTMLElement>, index: number) {
    if (event.button !== 0 || spaceHeld) return;
    const page = pages[index];
    const frame = frames.get(page.slug);
    if (!frame) return;
    event.stopPropagation();
    userMovedView.current = true;
    viewportRef.current?.setPointerCapture(event.pointerId);
    onSelect(index);
    frameDrag.current = {
      slug: page.slug,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: { x: frame.x, y: frame.y },
      moved: false,
    };
  }

  const current = view ?? { zoom: 0.25, x: 48, y: 48 };
  const visible =
    pages.length > VIRTUALIZE_AFTER && view
      ? visibleFrameSlugs(frames, current, size)
      : null;

  function frameRect(slug: string) {
    const f = frames.get(slug)!;
    if (drag?.slug === slug) return { ...f, x: drag.position.x, y: drag.position.y };
    return f;
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-stone-300 bg-stone-100">
      <div
        ref={viewportRef}
        data-testid="pages-board"
        onPointerDown={onViewportPointerDown}
        onPointerMove={onViewportPointerMove}
        onPointerUp={onViewportPointerUp}
        onPointerCancel={onViewportPointerUp}
        className={`relative min-h-0 flex-1 overflow-hidden select-none ${
          panning ? "cursor-grabbing" : spaceHeld ? "cursor-grab" : ""
        }`}
        style={{
          backgroundImage: "radial-gradient(circle, #c7c2b8 1px, transparent 1px)",
          backgroundSize: `${Math.max(8, 24 * current.zoom)}px ${Math.max(8, 24 * current.zoom)}px`,
          backgroundPosition: `${current.x}px ${current.y}px`,
        }}
      >
        {/* Marcos (en px del lienzo de páginas, escalados en bloque). */}
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ transform: `translate(${current.x}px, ${current.y}px) scale(${current.zoom})` }}
        >
          {pages.map((page, index) => {
            const f = frameRect(page.slug);
            const selected = index === activeIndex;
            const showContent = !visible || visible.has(page.slug);
            return (
              <div
                key={page.slug}
                role="button"
                tabIndex={0}
                aria-label={`Página «${page.title}» en la vista general`}
                aria-pressed={selected}
                data-board-page={page.slug}
                onClick={() => onSelect(index)}
                onDoubleClick={() => onOpen(index)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    onOpen(index);
                  }
                }}
                onFocus={() => {
                  if (!selected) onSelect(index);
                }}
                className="absolute overflow-hidden bg-white shadow-md outline-none"
                style={{
                  left: f.x,
                  top: f.y,
                  width: f.w,
                  height: f.h,
                  boxShadow: selected
                    ? `0 0 0 ${3 / current.zoom}px #1d685c`
                    : undefined,
                }}
              >
                {showContent ? (
                  <div
                    inert
                    aria-hidden="true"
                    className="pointer-events-none"
                    style={{ width: f.w, height: f.h, overflow: "hidden" }}
                  >
                    <SiteVisual
                      width={page.canvas.width}
                      height={page.canvas.height}
                      background={page.canvas.background}
                      objects={page.canvas.objects}
                      booking={BOOKING_PLACEHOLDER}
                      sitePath={sitePath}
                      homeSlug={homeSlug}
                    />
                  </div>
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center text-5xl text-stone-300"
                    style={{ background: page.canvas.background }}
                  >
                    {page.title}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Nombres de los marcos, en px de pantalla para que siempre se lean. */}
        {pages.map((page, index) => {
          const f = frameRect(page.slug);
          const selected = index === activeIndex;
          return (
            <div
              key={page.slug}
              onPointerDown={(event) => onLabelPointerDown(event, index)}
              onDoubleClick={() => onOpen(index)}
              title="Arrastrá para mover la página · doble clic para editarla"
              className={`absolute flex max-w-[260px] cursor-move items-center gap-1 truncate rounded px-1 text-xs font-medium ${
                selected ? "text-brand-700" : "text-stone-600"
              }`}
              style={{
                left: current.x + f.x * current.zoom,
                top: current.y + f.y * current.zoom - LABEL_HEIGHT,
                height: LABEL_HEIGHT - 4,
                maxWidth: Math.max(60, f.w * current.zoom),
              }}
            >
              {index === 0 && (
                <span aria-label="Página de inicio" title="Página de inicio">
                  ⌂
                </span>
              )}
              <span className="truncate">{page.title}</span>
            </div>
          );
        })}
      </div>

      {/* Ayuda y zoom */}
      <div className="flex items-center gap-2 border-t border-stone-300 bg-white px-3 py-1.5 text-[11px] text-stone-500">
        <span className="min-w-0 truncate">
          Doble clic o Enter para editar una página · arrastrá su nombre para moverla · Espacio +
          arrastrar o la rueda para desplazarte · Ctrl + rueda para el zoom
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => zoomAroundCenter(1 / 1.25)}
            className="rounded border border-stone-300 px-1.5 text-xs hover:bg-stone-100"
            title="Alejar"
            aria-label="Alejar"
          >
            −
          </button>
          <button
            type="button"
            onClick={fit}
            className="rounded border border-stone-300 px-1.5 text-xs hover:bg-stone-100"
            title="Ver todas las páginas"
          >
            Ajustar
          </button>
          <button
            type="button"
            onClick={() => zoomAroundCenter(1.25)}
            className="rounded border border-stone-300 px-1.5 text-xs hover:bg-stone-100"
            title="Acercar"
            aria-label="Acercar"
          >
            +
          </button>
          <span className="w-10 text-right tabular-nums" aria-live="polite">
            {Math.round(current.zoom * 100)} %
          </span>
        </div>
      </div>
    </div>
  );
}
