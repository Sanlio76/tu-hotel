"use client";

import { useRef, useState } from "react";

import {
  layerBlockKey,
  layerBlocks,
  moveLayerBlock,
  moveLayerBlockTo,
  objectDisplayName,
  type LayerBlock,
} from "@/lib/canvas-layers";
import type { CanvasObject } from "@/lib/website";

import { SiteIcon, type SiteIconName } from "./site-icons";

/**
 * Panel «Capas» del riel (Fase 2A): la pila de objetos de la página activa,
 * de encima hacia abajo. Cada grupo se muestra junto y se puede plegar;
 * el ojo oculta o muestra (objeto o grupo entero), el lápiz pone un nombre
 * a mano (vacío = el de siempre) y el orden se cambia con los botones
 * Subir/Bajar, con Alt+Flecha sobre la fila o arrastrando. Todo cambio se
 * confirma una sola vez, así que es un solo paso de deshacer.
 */

export type LayersPanelProps = {
  objects: CanvasObject[];
  selectedIds: string[];
  canvasSelected: boolean;
  onSelectCanvas: () => void;
  onToggleSelect: (id: string, additive: boolean) => void;
  onToggleLock: (ids: string[], locked: boolean) => void;
  onSetHidden: (ids: string[], hidden: boolean) => void;
  onRename: (id: string, name: string) => void;
  onReorder: (objects: CanvasObject[]) => void;
};

function iconoDe(o: CanvasObject): SiteIconName {
  if (o.type === "text") return "text";
  if (o.type === "image") return "image";
  if (o.type === "carousel") return "carousel";
  if (o.type === "button") return "button";
  if (o.type === "shape") return o.shape === "ellipse" ? "ellipse" : o.shape === "line" ? "line" : "rect";
  if (o.type === "path") return "pen";
  if (o.type === "video") return "video";
  return "calendar";
}

const botonChico =
  "shrink-0 rounded px-1 py-1 text-xs leading-none outline-none hover:bg-stone-200/70 focus-visible:ring-2 focus-visible:ring-brand-600/40 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent";

export function LayersPanel({
  objects,
  selectedIds,
  canvasSelected,
  onSelectCanvas,
  onToggleSelect,
  onToggleLock,
  onSetHidden,
  onRename,
  onReorder,
}: LayersPanelProps) {
  const [cerrados, setCerrados] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const canceladoRef = useRef(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const blocks = layerBlocks(objects);

  function confirmarOrden(next: CanvasObject[]) {
    if (next !== objects) onReorder(next);
  }

  function mover(clave: string, direction: 1 | -1) {
    confirmarOrden(moveLayerBlock(objects, clave, direction));
  }

  function empezarRenombre(obj: CanvasObject) {
    canceladoRef.current = false;
    setEditingId(obj.id);
    setDraft(obj.name ?? "");
  }

  function confirmarRenombre(obj: CanvasObject) {
    if (canceladoRef.current) {
      canceladoRef.current = false;
      setEditingId(null);
      return;
    }
    onRename(obj.id, draft);
    setEditingId(null);
  }

  function accesorioArrastrar(clave: string) {
    return {
      draggable: !editingId,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.setData("text/plain", clave);
        e.dataTransfer.effectAllowed = "move";
        setDragKey(clave);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!dragKey || dragKey === clave) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (overKey !== clave) setOverKey(clave);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const origen = e.dataTransfer.getData("text/plain") || dragKey;
        setDragKey(null);
        setOverKey(null);
        if (origen && origen !== clave) {
          confirmarOrden(moveLayerBlockTo(objects, origen, clave));
        }
      },
      onDragEnd: () => {
        setDragKey(null);
        setOverKey(null);
      },
    };
  }

  function botonSeleccion(
    obj: CanvasObject,
    claveBloque: string,
    contenido: React.ReactNode,
    extra?: { conTecla?: boolean },
  ) {
    return (
      <button
        type="button"
        onClick={(e) => onToggleSelect(obj.id, e.shiftKey)}
        onKeyDown={
          extra?.conTecla
            ? (e) => {
                if (!e.altKey) return;
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  mover(claveBloque, 1);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  mover(claveBloque, -1);
                }
              }
            : undefined
        }
        onDoubleClick={() => empezarRenombre(obj)}
        title="Clic para seleccionar · Shift+clic para sumar a la selección · Alt+Flecha arriba/abajo para reordenar · Doble clic para renombrar"
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-2 py-1 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
          selectedIds.includes(obj.id) ? "bg-[var(--sit-accent,#134E48)] text-white" : "text-stone-600 hover:bg-stone-200/70"
        }`}
      >
        {contenido}
      </button>
    );
  }

  function etiqueta(obj: CanvasObject) {
    return (
      <span
        className={`truncate ${obj.locked ? "italic opacity-60" : ""} ${obj.hidden ? "opacity-50" : ""}`}
      >
        {objectDisplayName(obj)}
      </span>
    );
  }

  function campoRenombre(obj: CanvasObject) {
    return (
      <input
        autoFocus
        value={draft}
        maxLength={60}
        aria-label={`Nombre de ${objectDisplayName(obj)}`}
        placeholder={objectDisplayName(obj)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => confirmarRenombre(obj)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          else if (e.key === "Escape") {
            canceladoRef.current = true;
            setEditingId(null);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="h-7 min-w-0 flex-1 rounded border border-stone-300 px-1.5 text-xs outline-none focus:border-brand-800"
      />
    );
  }

  function botonesObjeto(
    obj: CanvasObject,
    orden?: { clave: string; indice: number; total: number; nombre: string },
  ) {
    const nombre = objectDisplayName(obj);
    return (
      <>
        <button
          type="button"
          onClick={() => onSetHidden([obj.id], !obj.hidden)}
          title={obj.hidden ? "Mostrar" : "Ocultar"}
          aria-label={`${obj.hidden ? "Mostrar" : "Ocultar"} ${nombre}`}
          className={`${botonChico} ${obj.hidden ? "opacity-100" : "opacity-40 hover:opacity-100"}`}
        >
          <SiteIcon name={obj.hidden ? "eyeOff" : "eye"} className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onToggleLock([obj.id], !obj.locked)}
          title={obj.locked ? "Desbloquear" : "Bloquear"}
          aria-label={obj.locked ? `Desbloquear ${nombre}` : `Bloquear ${nombre}`}
          className={`${botonChico} ${obj.locked ? "opacity-100" : "opacity-40 hover:opacity-100"}`}
        >
          <SiteIcon name={obj.locked ? "lock" : "unlock"} className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => empezarRenombre(obj)}
          title="Renombrar"
          aria-label={`Renombrar ${nombre}`}
          className={`${botonChico} opacity-40 hover:opacity-100`}
        >
          <SiteIcon name="pencil" className="h-4 w-4" />
        </button>
        {orden && (
          <>
            <button
              type="button"
              onClick={() => mover(orden.clave, 1)}
              disabled={orden.indice === 0}
              title="Subir (Alt+Flecha arriba)"
              aria-label={`Subir ${orden.nombre}`}
              className={botonChico}
            >
              <SiteIcon name="arrowUp" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => mover(orden.clave, -1)}
              disabled={orden.indice === orden.total - 1}
              title="Bajar (Alt+Flecha abajo)"
              aria-label={`Bajar ${orden.nombre}`}
              className={botonChico}
            >
              <SiteIcon name="arrowDown" className="h-4 w-4" />
            </button>
          </>
        )}
      </>
    );
  }

  function filaMiembro(obj: CanvasObject) {
    return (
      <div key={obj.id} className="mb-1 flex items-center gap-1">
        {editingId === obj.id
          ? campoRenombre(obj)
          : botonSeleccion(obj, obj.groupId ?? obj.id, (
              <>
                <SiteIcon name={iconoDe(obj)} className="h-4 w-4 shrink-0 opacity-70" />
                {etiqueta(obj)}
              </>
            ))}
        {editingId !== obj.id && botonesObjeto(obj)}
      </div>
    );
  }

  function filaSimple(block: Extract<LayerBlock, { kind: "single" }>, indice: number) {
    const obj = block.object;
    const clave = layerBlockKey(block);
    const sobre = overKey === clave;
    return (
      <div
        key={clave}
        {...accesorioArrastrar(clave)}
        className={`mb-1 flex items-center gap-1 rounded ${sobre ? "bg-[var(--sit-accent-soft,#E7EFED)]" : ""}`}
        title="Arrastrá para reordenar"
      >
        <span className="shrink-0 cursor-grab text-stone-300" aria-hidden="true">
          <SiteIcon name="grip" className="h-4 w-4" />
        </span>
        {editingId === obj.id
          ? campoRenombre(obj)
          : botonSeleccion(
              obj,
              clave,
              (
                <>
                  <SiteIcon name={iconoDe(obj)} className="h-4 w-4 shrink-0 opacity-70" />
                  {etiqueta(obj)}
                </>
              ),
              { conTecla: true },
            )}
        {editingId !== obj.id &&
          botonesObjeto(obj, {
            clave,
            indice,
            total: blocks.length,
            nombre: objectDisplayName(obj),
          })}
      </div>
    );
  }

  function filaGrupo(block: Extract<LayerBlock, { kind: "group" }>, indice: number) {
    const clave = layerBlockKey(block);
    const cerrado = cerrados.includes(block.groupId);
    const n = block.objects.length;
    const textoGrupo = n === 1 ? "Grupo · 1 objeto" : `Grupo · ${n} objetos`;
    const todosOcultos = block.objects.every((o) => o.hidden);
    const todosBloqueados = block.objects.every((o) => o.locked);
    const ids = block.objects.map((o) => o.id);
    const sobre = overKey === clave;
    return (
      <div key={clave} className="mb-1">
        <div
          {...accesorioArrastrar(clave)}
          className={`flex items-center gap-1 rounded ${sobre ? "bg-[var(--sit-accent-soft,#E7EFED)]" : ""}`}
          title="Arrastrá para reordenar el grupo"
        >
          <span className="shrink-0 cursor-grab text-stone-300" aria-hidden="true">
            <SiteIcon name="grip" className="h-4 w-4" />
          </span>
          <button
            type="button"
            aria-expanded={!cerrado}
            aria-label={`${cerrado ? "Abrir" : "Cerrar"} grupo de ${n} objetos`}
            title={cerrado ? "Abrir grupo" : "Cerrar grupo"}
            onClick={() =>
              setCerrados((prev) =>
                cerrado ? prev.filter((g) => g !== block.groupId) : [...prev, block.groupId],
              )
            }
            className="shrink-0 rounded px-1 py-1 outline-none hover:bg-stone-200/70 focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <SiteIcon
              name="chevronDown"
              className={`h-4 w-4 text-stone-500 transition-transform ${cerrado ? "-rotate-90" : ""}`}
            />
          </button>
          {botonSeleccion(
            block.objects[0],
            clave,
            (
              <>
                <SiteIcon name="layers" className="h-4 w-4 shrink-0 opacity-70" />
                <span className={`truncate ${todosOcultos ? "opacity-50" : ""}`}>{textoGrupo}</span>
              </>
            ),
            { conTecla: true },
          )}
          <button
            type="button"
            onClick={() => onSetHidden(ids, !todosOcultos)}
            title={todosOcultos ? "Mostrar grupo" : "Ocultar grupo"}
            aria-label={`${todosOcultos ? "Mostrar" : "Ocultar"} grupo de ${n} objetos`}
            className={`${botonChico} ${todosOcultos ? "opacity-100" : "opacity-40 hover:opacity-100"}`}
          >
            <SiteIcon name={todosOcultos ? "eyeOff" : "eye"} className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onToggleLock(ids, !todosBloqueados)}
            title={todosBloqueados ? "Desbloquear grupo" : "Bloquear grupo"}
            aria-label={`${todosBloqueados ? "Desbloquear" : "Bloquear"} grupo de ${n} objetos`}
            className={`${botonChico} ${todosBloqueados ? "opacity-100" : "opacity-40 hover:opacity-100"}`}
          >
            <SiteIcon name={todosBloqueados ? "lock" : "unlock"} className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => mover(clave, 1)}
            disabled={indice === 0}
            title="Subir grupo (Alt+Flecha arriba)"
            aria-label={`Subir grupo de ${n} objetos`}
            className={botonChico}
          >
            <SiteIcon name="arrowUp" className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => mover(clave, -1)}
            disabled={indice === blocks.length - 1}
            title="Bajar grupo (Alt+Flecha abajo)"
            aria-label={`Bajar grupo de ${n} objetos`}
            className={botonChico}
          >
            <SiteIcon name="arrowDown" className="h-4 w-4" />
          </button>
        </div>
        {!cerrado && <div className="ml-5">{block.objects.map(filaMiembro)}</div>}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={onSelectCanvas}
        className={`mb-1 flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
          canvasSelected ? "bg-[var(--sit-accent,#134E48)] text-white" : "text-stone-600 hover:bg-stone-200/70"
        }`}
      >
        <SiteIcon name="rect" className="h-4 w-4 shrink-0" />
        <span className="truncate">Lienzo / fondo</span>
      </button>
      {blocks.map((block, indice) =>
        block.kind === "group" ? filaGrupo(block, indice) : filaSimple(block, indice),
      )}
      {objects.length === 0 && (
        <p className="px-2 py-3 text-xs text-stone-400">
          Todavía no hay objetos. Usá las herramientas del lienzo.
        </p>
      )}
    </>
  );
}
