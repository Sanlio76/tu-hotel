"use client";

import { useRef, useState } from "react";

import type { CanvasObject } from "@/lib/website";

type Guide = { axis: "x" | "y"; pos: number };

const RULER = 24;
const SNAP = 5;
const GRID = 20;

function newId(): string {
  return Math.random().toString(36).slice(2, 9);
}

function computeGuides(
  dragged: CanvasObject,
  others: CanvasObject[],
  width: number,
  height: number,
): { guides: Guide[]; x: number; y: number } {
  const d = {
    left: dragged.x,
    centerX: dragged.x + dragged.w / 2,
    right: dragged.x + dragged.w,
    top: dragged.y,
    centerY: dragged.y + dragged.h / 2,
    bottom: dragged.y + dragged.h,
  };
  const guides: Guide[] = [];
  let x = dragged.x;
  let y = dragged.y;

  const targets: { left: number; centerX: number; right: number; top: number; centerY: number; bottom: number }[] =
    others.map((o) => ({
      left: o.x,
      centerX: o.x + o.w / 2,
      right: o.x + o.w,
      top: o.y,
      centerY: o.y + o.h / 2,
      bottom: o.y + o.h,
    }));
  // centro del lienzo
  targets.push({
    left: width / 2,
    centerX: width / 2,
    right: width / 2,
    top: height / 2,
    centerY: height / 2,
    bottom: height / 2,
  });

  let bestDx = 0;
  let bestDy = 0;

  for (const t of targets) {
    // ejes verticales (x)
    const xChecks: Array<[number, number]> = [
      [d.left, t.left],
      [d.centerX, t.centerX],
      [d.right, t.right],
    ];
    for (const [dv, tv] of xChecks) {
      const diff = tv - dv;
      if (Math.abs(diff) < SNAP && Math.abs(diff) < Math.abs(bestDx)) {
        bestDx = diff;
        guides.push({ axis: "x", pos: tv });
      }
    }
    // ejes horizontales (y)
    const yChecks: Array<[number, number]> = [
      [d.top, t.top],
      [d.centerY, t.centerY],
      [d.bottom, t.bottom],
    ];
    for (const [dv, tv] of yChecks) {
      const diff = tv - dv;
      if (Math.abs(diff) < SNAP && Math.abs(diff) < Math.abs(bestDy)) {
        bestDy = diff;
        guides.push({ axis: "y", pos: tv });
      }
    }
  }

  if (bestDx !== 0) x += bestDx;
  if (bestDy !== 0) y += bestDy;

  // dedupe guides
  const unique = guides.filter(
    (g, i) => guides.findIndex((h) => h.axis === g.axis && h.pos === g.pos) === i,
  );

  return { guides: unique, x, y };
}

export function CanvasEditor({
  width,
  height,
  background,
  objects,
  onChange,
  onUpload,
}: {
  width: number;
  height: number;
  background: string;
  objects: CanvasObject[];
  onChange: (objects: CanvasObject[]) => void;
  onUpload: (file: File) => Promise<string | null>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [drag, setDrag] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resize, setResize] = useState<{
    id: string;
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const [snapGrid, setSnapGrid] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<HTMLInputElement>(null);

  const selected = objects.find((o) => o.id === selectedId) ?? null;

  function update(id: string, patch: Partial<CanvasObject>) {
    onChange(objects.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }

  function addText() {
    const obj: CanvasObject = {
      id: newId(),
      type: "text",
      x: 80,
      y: 80,
      w: 240,
      h: 70,
      text: "Escribí tu texto",
      fontSize: 28,
      color: "#22302c",
      align: "left",
      bold: false,
    };
    onChange([...objects, obj]);
    setSelectedId(obj.id);
  }

  async function addImage(file: File) {
    const url = await onUpload(file);
    if (!url) return;
    const obj: CanvasObject = {
      id: newId(),
      type: "image",
      x: 120,
      y: 120,
      w: 240,
      h: 160,
      url,
      alt: "",
    };
    onChange([...objects, obj]);
    setSelectedId(obj.id);
  }

  function addBooking() {
    const obj: CanvasObject = {
      id: newId(),
      type: "booking",
      x: 100,
      y: 400,
      w: 420,
      h: 320,
    };
    onChange([...objects, obj]);
    setSelectedId(obj.id);
  }

  function removeSelected() {
    if (!selectedId) return;
    onChange(objects.filter((o) => o.id !== selectedId));
    setSelectedId(null);
  }

  function startDrag(e: React.PointerEvent, obj: CanvasObject) {
    e.preventDefault();
    setSelectedId(obj.id);
    setEditingId(null);
    setDrag({ id: obj.id, startX: e.clientX, startY: e.clientY, origX: obj.x, origY: obj.y });
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function moveDrag(e: React.PointerEvent) {
    if (!drag) return;
    const obj = objects.find((o) => o.id === drag.id);
    if (!obj) return;
    const nx = drag.origX + (e.clientX - drag.startX);
    const ny = drag.origY + (e.clientY - drag.startY);
    const result = computeGuides(
      { ...obj, x: nx, y: ny },
      objects.filter((o) => o.id !== drag.id),
      width,
      height,
    );
    setGuides(result.guides);
    let fx = result.x;
    let fy = result.y;
    if (snapGrid) {
      fx = Math.round(fx / GRID) * GRID;
      fy = Math.round(fy / GRID) * GRID;
    }
    update(drag.id, { x: Math.max(0, fx), y: Math.max(0, fy) });
  }

  function endDrag() {
    setDrag(null);
    setGuides([]);
  }

  function startResize(e: React.PointerEvent, obj: CanvasObject) {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(obj.id);
    setResize({ id: obj.id, startX: e.clientX, startY: e.clientY, origW: obj.w, origH: obj.h });
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function moveResize(e: React.PointerEvent) {
    if (!resize) return;
    const nw = Math.max(24, resize.origW + (e.clientX - resize.startX));
    const nh = Math.max(24, resize.origH + (e.clientY - resize.startY));
    update(resize.id, { w: nw, h: nh });
  }

  function endResize() {
    setResize(null);
  }

  function toggleBold() {
    if (selected) update(selected.id, { bold: !selected.bold });
  }

  function cycleAlign() {
    if (!selected) return;
    const order: Array<"left" | "center" | "right"> = ["left", "center", "right"];
    const next = order[(order.indexOf(selected.align ?? "left") + 1) % order.length];
    update(selected.id, { align: next });
  }

  function moveLayer(delta: number) {
    if (!selectedId) return;
    const i = objects.findIndex((o) => o.id === selectedId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= objects.length) return;
    const next = [...objects];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  return (
    <div className="space-y-3">
      {/* barra de herramientas */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={addText} className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium hover:bg-stone-100">
          + Texto
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium hover:bg-stone-100"
        >
          + Imagen
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) addImage(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => svgRef.current?.click()}
          className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium hover:bg-stone-100"
          title="Vector / SVG"
        >
          + Vector
        </button>
        <input
          ref={svgRef}
          type="file"
          accept=".svg,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) addImage(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={addBooking}
          className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium hover:bg-stone-100"
        >
          + Reserva
        </button>

        {selected?.type === "text" && (
          <>
            <label className="flex items-center gap-1 text-xs text-stone-600">
              Tamaño
              <input
                type="range"
                min={10}
                max={96}
                value={selected.fontSize ?? 28}
                onChange={(e) => update(selected.id, { fontSize: Number(e.target.value) })}
                className="w-24"
              />
              <span className="tabular-nums">{selected.fontSize ?? 28}px</span>
            </label>
            <label className="flex items-center gap-1 text-xs text-stone-600">
              Color
              <input
                type="color"
                value={selected.color ?? "#22302c"}
                onChange={(e) => update(selected.id, { color: e.target.value })}
                className="h-6 w-8 cursor-pointer rounded border border-stone-300"
              />
            </label>
            <button type="button" onClick={toggleBold} className={`rounded border px-2 py-0.5 text-xs ${selected.bold ? "border-brand-800 bg-brand-800 text-white" : "border-stone-300"}`}>
              N
            </button>
            <button type="button" onClick={cycleAlign} className="rounded border border-stone-300 px-2 py-0.5 text-xs">
              Alinear: {selected.align ?? "izq"}
            </button>
          </>
        )}

        {selected && (
          <>
            <button type="button" onClick={() => moveLayer(1)} title="Traer adelante" className="rounded border border-stone-300 px-2 py-0.5 text-xs hover:bg-stone-100">▲</button>
            <button type="button" onClick={() => moveLayer(-1)} title="Enviar atrás" className="rounded border border-stone-300 px-2 py-0.5 text-xs hover:bg-stone-100">▼</button>
          </>
        )}

        <button
          type="button"
          onClick={() => setSnapGrid((v) => !v)}
          title="Ajustar a la rejilla (20px)"
          className={`rounded border px-2 py-0.5 text-xs ${snapGrid ? "border-brand-800 bg-brand-800 text-white" : "border-stone-300 text-stone-600 hover:bg-stone-100"}`}
        >
          Rejilla
        </button>

        <button type="button" onClick={removeSelected} disabled={!selected} className="ml-auto rounded border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40">
          Eliminar
        </button>
      </div>

      {/* lienzo con reglas */}
      <div className="overflow-auto rounded-xl border border-stone-300 bg-stone-100">
        <div style={{ position: "relative", width: width + RULER, height: height + RULER }}>
          {/* regla superior */}
          <div
            className="absolute bg-stone-200 text-stone-500"
            style={{ top: 0, left: RULER, width, height: RULER, fontSize: 9 }}
          >
            {Array.from({ length: Math.floor(width / 50) + 1 }, (_, i) => i * 50).map((p) => (
              <span key={p} style={{ position: "absolute", left: p, top: 0 }}>
                <span style={{ position: "absolute", left: 0, top: 0, width: 1, height: p % 100 === 0 ? RULER : RULER / 2, background: "#a8a29e" }} />
                {p % 100 === 0 && <span style={{ position: "absolute", left: 3, top: 10 }}>{p}</span>}
              </span>
            ))}
          </div>
          {/* regla izquierda */}
          <div
            className="absolute bg-stone-200 text-stone-500"
            style={{ top: RULER, left: 0, width: RULER, height, fontSize: 9 }}
          >
            {Array.from({ length: Math.floor(height / 50) + 1 }, (_, i) => i * 50).map((p) => (
              <span key={p} style={{ position: "absolute", top: p, left: 0 }}>
                <span style={{ position: "absolute", top: 0, left: 0, height: 1, width: p % 100 === 0 ? RULER : RULER / 2, background: "#a8a29e" }} />
                {p % 100 === 0 && <span style={{ position: "absolute", top: 3, left: 3, transform: "rotate(-90deg)", transformOrigin: "left top" }}>{p}</span>}
              </span>
            ))}
          </div>

          {/* área del lienzo */}
          <div
            style={{
              position: "absolute",
              top: RULER,
              left: RULER,
              width,
              height,
              backgroundColor: background,
              backgroundImage: "radial-gradient(circle, #00000010 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
          >
            {objects.map((obj) => (
              <div
                key={obj.id}
                onPointerDown={(e) => startDrag(e, obj)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onDoubleClick={() => obj.type === "text" && setEditingId(obj.id)}
                style={{
                  position: "absolute",
                  left: obj.x,
                  top: obj.y,
                  width: obj.w,
                  height: obj.h,
                  cursor: "move",
                  outline: selectedId === obj.id ? "2px solid #b98a2e" : "1px solid transparent",
                  boxShadow: selectedId === obj.id ? "0 0 0 1px #fff inset" : undefined,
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
                    <span>🛏️ Reservas</span>
                    <span style={{ fontSize: 11, fontWeight: 400 }}>disponibilidad y reserva</span>
                  </div>
                ) : obj.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={obj.url}
                    alt={obj.alt ?? ""}
                    draggable={false}
                    style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }}
                  />
                ) : null}

                {selectedId === obj.id && (
                  <div
                    onPointerDown={(e) => startResize(e, obj)}
                    onPointerMove={moveResize}
                    onPointerUp={endResize}
                    style={{
                      position: "absolute",
                      right: -5,
                      bottom: -5,
                      width: 12,
                      height: 12,
                      background: "#fff",
                      border: "1px solid #b98a2e",
                      borderRadius: 2,
                      cursor: "nwse-resize",
                      zIndex: 5,
                    }}
                  />
                )}
              </div>
            ))}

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
  );
}
