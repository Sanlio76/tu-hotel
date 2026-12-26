"use client";

import { useRef, useState, type ReactNode } from "react";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import {
  layerBlockKey,
  layerBlocks,
  moveLayerBlock,
  moveLayerBlockTo,
  moveLayerMember,
  objectDisplayName,
  type LayerBlock,
  type LayerPlacement,
} from "@/lib/canvas-layers";
import type { CanvasObject } from "@/lib/website";

import { SiteIcon, type SiteIconName } from "./site-icons";

/**
 * Panel «Capas» del riel (Fase 2A): la pila de objetos de la página activa,
 * de encima hacia abajo. Cada grupo se muestra junto y se puede plegar;
 * el ojo oculta o muestra (objeto o grupo entero), el lápiz pone un nombre
 * a mano (vacío = el de siempre) y el orden se cambia arrastrando con
 * `@dnd-kit` (con una línea donde va a caer), con los botones Subir/Bajar
 * de la fila elegida, con Alt+Flecha o con Espacio+flechas sobre el agarre.
 * Arrastrar un objeto de un grupo hacia otra capa lo saca del grupo (y si
 * el grupo queda con uno solo, se deshace). Todo cambio se confirma una
 * sola vez: un solo paso de deshacer.
 *
 * Las filas dejan todo el ancho al nombre: los botones van superpuestos a
 * la derecha y aparecen al pasar el mouse, con el foco del teclado o en la
 * fila elegida (en pantallas táctiles quedan visibles en la fila elegida).
 * El ojo y el candado activos se ven siempre.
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

type FlatItem = { key: string; kind: "single" | "group" | "member" };

function aplanar(blocks: LayerBlock[], cerrados: string[]): FlatItem[] {
  const out: FlatItem[] = [];
  for (const block of blocks) {
    if (block.kind === "single") {
      out.push({ key: block.object.id, kind: "single" });
    } else {
      out.push({ key: `grupo:${block.groupId}`, kind: "group" });
      if (!cerrados.includes(block.groupId)) {
        for (const obj of block.objects) out.push({ key: obj.id, kind: "member" });
      }
    }
  }
  return out;
}

const baseBoton =
  "shrink-0 overflow-hidden rounded py-1 text-xs leading-none outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-brand-600/40 disabled:cursor-not-allowed disabled:pointer-events-none disabled:opacity-30";

function claseAccion(activa: boolean, forzada = false): string {
  // Sin nada que mostrar, el botón no ocupa lugar; aparece al pasar el mouse o con el foco.
  // Con un solo objeto elegido se quedan a la vista (también en pantallas táctiles, sin hover);
  // con varios elegidos no: los nombres se leen completos hasta pasar el mouse o dar foco.
  if (activa || forzada) return `${baseBoton} w-auto px-1 pointer-events-auto opacity-100`;
  return `${baseBoton} w-0 px-0 pointer-events-none opacity-0 group-hover:w-6 group-hover:px-1 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:w-6 group-focus-within:px-1 group-focus-within:pointer-events-auto group-focus-within:opacity-100`;
}

type OrdenProps = {
  onSubir: () => void;
  onBajar: () => void;
  subirDeshabilitado: boolean;
  bajarDeshabilitado: boolean;
  nombreOrden: string;
};

function BotonesFila({
  nombre,
  oculto,
  bloqueado,
  elegida,
  soloUno = false,
  onToggleHidden,
  onToggleLock,
  onRenombrar,
  orden,
}: {
  nombre: string;
  oculto: boolean;
  bloqueado: boolean;
  elegida: boolean;
  soloUno?: boolean;
  onToggleHidden: () => void;
  onToggleLock: () => void;
  onRenombrar?: () => void;
  orden?: OrdenProps;
}) {
  const forzada = elegida && soloUno;
  const hayActivos = oculto || bloqueado;
  return (
    <div
      className={`pointer-events-none absolute inset-y-0 right-1 z-10 flex items-center gap-0.5 rounded text-stone-600 ${
        elegida
          ? "bg-[var(--sit-accent,#134E48)] text-white"
          : hayActivos
            ? "bg-white/95"
            : "group-hover:bg-white/95 group-focus-within:bg-white/95"
      }`}
    >
      <button
        type="button"
        onClick={onToggleHidden}
        title={oculto ? "Mostrar" : "Ocultar"}
        aria-label={`${oculto ? "Mostrar" : "Ocultar"} ${nombre}`}
        className={claseAccion(oculto, forzada)}
      >
        <SiteIcon name={oculto ? "eyeOff" : "eye"} className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={onToggleLock}
        title={bloqueado ? "Desbloquear" : "Bloquear"}
        aria-label={bloqueado ? `Desbloquear ${nombre}` : `Bloquear ${nombre}`}
        className={claseAccion(bloqueado, forzada)}
      >
        <SiteIcon name={bloqueado ? "lock" : "unlock"} className="h-4 w-4" />
      </button>
      {onRenombrar && (
        <button
          type="button"
          onClick={onRenombrar}
          title="Renombrar"
          aria-label={`Renombrar ${nombre}`}
          className={claseAccion(false, forzada)}
        >
          <SiteIcon name="pencil" className="h-4 w-4" />
        </button>
      )}
      {orden && (
        <>
          <button
            type="button"
            onClick={orden.onSubir}
            disabled={orden.subirDeshabilitado}
            title="Subir (Alt+Flecha arriba)"
            aria-label={`Subir ${orden.nombreOrden}`}
            className={claseAccion(false, forzada)}
          >
            <SiteIcon name="arrowUp" className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={orden.onBajar}
            disabled={orden.bajarDeshabilitado}
            title="Bajar (Alt+Flecha abajo)"
            aria-label={`Bajar ${orden.nombreOrden}`}
            className={claseAccion(false, forzada)}
          >
            <SiteIcon name="arrowDown" className="h-4 w-4" />
          </button>
        </>
      )}
    </div>
  );
}

type Comunes = {
  selectedIds: string[];
  soloUno: boolean;
  editingId: string | null;
  onToggleSelect: LayersPanelProps["onToggleSelect"];
  onToggleLock: LayersPanelProps["onToggleLock"];
  onSetHidden: LayersPanelProps["onSetHidden"];
  onMoverBloque: (clave: string, direction: 1 | -1) => void;
  onMoverMiembro: (id: string, direction: 1 | -1) => void;
  empezarRenombre: (obj: CanvasObject) => void;
  campoRenombre: (obj: CanvasObject) => ReactNode;
  overKey: string | null;
  overPlacement: LayerPlacement | undefined;
};

/** Envoltorio arrastrable (dnd-kit) con la línea de inserción cuando otra fila va a caer ahí. */
function EnvoltorioArrastrable({
  id,
  disabled,
  linea,
  nombre,
  className = "",
  children,
}: {
  id: string;
  disabled?: boolean;
  linea?: LayerPlacement;
  nombre: string;
  className?: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.55 : undefined,
        zIndex: isDragging ? 20 : undefined,
      }}
      className={`group relative mb-1 flex items-center gap-1 rounded ${className}`}
    >
      {linea && (
        <span
          aria-hidden="true"
          className={`absolute left-1 right-1 z-30 h-[3px] rounded-full bg-[var(--sit-accent,#134E48)] ${
            linea === "above" ? "-top-[5px]" : "-bottom-[5px]"
          }`}
        />
      )}
      <span
        {...attributes}
        {...listeners}
        aria-label={`Arrastrar ${nombre}`}
        title="Arrastrá para reordenar (también Espacio y flechas)"
        className="shrink-0 cursor-grab touch-none rounded px-0.5 py-1 text-stone-300 outline-none hover:text-stone-500 focus-visible:ring-2 focus-visible:ring-brand-600/40 active:cursor-grabbing"
      >
        <SiteIcon name="grip" className="h-4 w-4" />
      </span>
      {children}
    </div>
  );
}

function BotonPrincipal({
  obj,
  contenido,
  elegida,
  comunes,
  onAltFlecha,
  onDobleClic,
}: {
  obj: CanvasObject;
  contenido: ReactNode;
  elegida: boolean;
  comunes: Comunes;
  onAltFlecha?: (direction: 1 | -1) => void;
  onDobleClic?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => comunes.onToggleSelect(obj.id, e.shiftKey)}
      onKeyDown={
        onAltFlecha
          ? (e) => {
              if (!e.altKey) return;
              if (e.key === "ArrowUp") {
                e.preventDefault();
                onAltFlecha(1);
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                onAltFlecha(-1);
              }
            }
          : undefined
      }
      onDoubleClick={onDobleClic}
      title="Clic para seleccionar · Shift+clic para sumar a la selección · Alt+Flecha arriba/abajo para reordenar · Doble clic para renombrar"
      className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-2 py-1 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
        elegida
          ? `bg-[var(--sit-accent,#134E48)] text-white ${comunes.soloUno ? "mr-[128px]" : ""}`
          : "text-stone-600 hover:bg-stone-200/70"
      }`}
    >
      {contenido}
    </button>
  );
}

function etiquetaDe(obj: CanvasObject) {
  return (
    <span className={`truncate ${obj.locked ? "italic opacity-60" : ""} ${obj.hidden ? "opacity-50" : ""}`}>
      {objectDisplayName(obj)}
    </span>
  );
}

function FilaSimple({
  block,
  indice,
  total,
  linea,
  comunes,
}: {
  block: Extract<LayerBlock, { kind: "single" }>;
  indice: number;
  total: number;
  linea?: LayerPlacement;
  comunes: Comunes;
}) {
  const obj = block.object;
  const clave = layerBlockKey(block);
  const nombre = objectDisplayName(obj);
  const elegida = comunes.selectedIds.includes(obj.id);
  const editando = comunes.editingId === obj.id;
  return (
    <EnvoltorioArrastrable id={clave} disabled={editando} linea={linea} nombre={nombre}>
      {editando ? (
        comunes.campoRenombre(obj)
      ) : (
        <>
          <BotonesFila
            nombre={nombre}
            oculto={Boolean(obj.hidden)}
            bloqueado={Boolean(obj.locked)}
            elegida={elegida}
            soloUno={comunes.soloUno}
            onToggleHidden={() => comunes.onSetHidden([obj.id], !obj.hidden)}
            onToggleLock={() => comunes.onToggleLock([obj.id], !obj.locked)}
            onRenombrar={() => comunes.empezarRenombre(obj)}
            orden={{
              onSubir: () => comunes.onMoverBloque(clave, 1),
              onBajar: () => comunes.onMoverBloque(clave, -1),
              subirDeshabilitado: indice === 0,
              bajarDeshabilitado: indice === total - 1,
              nombreOrden: nombre,
            }}
          />
          <BotonsPrincipalSimple obj={obj} elegida={elegida} clave={clave} comunes={comunes} />
        </>
      )}
    </EnvoltorioArrastrable>
  );
}

function BotonsPrincipalSimple({
  obj,
  elegida,
  clave,
  comunes,
}: {
  obj: CanvasObject;
  elegida: boolean;
  clave: string;
  comunes: Comunes;
}) {
  return (
    <BotonPrincipal
      obj={obj}
      elegida={elegida}
      comunes={comunes}
      onAltFlecha={(dir) => comunes.onMoverBloque(clave, dir)}
      onDobleClic={() => comunes.empezarRenombre(obj)}
      contenido={
        <>
          <SiteIcon name={iconoDe(obj)} className="h-4 w-4 shrink-0 opacity-70" />
          {etiquetaDe(obj)}
        </>
      }
    />
  );
}

function FilaMiembro({
  obj,
  indice,
  totalMiembros,
  linea,
  comunes,
}: {
  obj: CanvasObject;
  indice: number;
  totalMiembros: number;
  linea?: LayerPlacement;
  comunes: Comunes;
}) {
  const nombre = objectDisplayName(obj);
  const elegida = comunes.selectedIds.includes(obj.id);
  const editando = comunes.editingId === obj.id;
  return (
    <EnvoltorioArrastrable
      id={obj.id}
      disabled={editando}
      linea={linea}
      nombre={nombre}
      className="ml-5"
    >
      {editando ? (
        comunes.campoRenombre(obj)
      ) : (
        <>
          <BotonesFila
            nombre={nombre}
            oculto={Boolean(obj.hidden)}
            bloqueado={Boolean(obj.locked)}
            elegida={elegida}
            soloUno={comunes.soloUno}
            onToggleHidden={() => comunes.onSetHidden([obj.id], !obj.hidden)}
            onToggleLock={() => comunes.onToggleLock([obj.id], !obj.locked)}
            onRenombrar={() => comunes.empezarRenombre(obj)}
            orden={{
              onSubir: () => comunes.onMoverMiembro(obj.id, 1),
              onBajar: () => comunes.onMoverMiembro(obj.id, -1),
              subirDeshabilitado: indice === 0,
              bajarDeshabilitado: indice === totalMiembros - 1,
              nombreOrden: nombre,
            }}
          />
          <BotonPrincipal
            obj={obj}
            elegida={elegida}
            comunes={comunes}
            onAltFlecha={(dir) => comunes.onMoverMiembro(obj.id, dir)}
            onDobleClic={() => comunes.empezarRenombre(obj)}
            contenido={
              <>
                <SiteIcon name={iconoDe(obj)} className="h-4 w-4 shrink-0 opacity-70" />
                {etiquetaDe(obj)}
              </>
            }
          />
        </>
      )}
    </EnvoltorioArrastrable>
  );
}

function FilaGrupo({
  block,
  indice,
  total,
  cerrado,
  onToggleCerrado,
  linea,
  comunes,
}: {
  block: Extract<LayerBlock, { kind: "group" }>;
  indice: number;
  total: number;
  cerrado: boolean;
  onToggleCerrado: () => void;
  linea?: LayerPlacement;
  comunes: Comunes;
}) {
  const clave = layerBlockKey(block);
  const n = block.objects.length;
  const textoGrupo = `Grupo (${n})`;
  const ids = block.objects.map((o) => o.id);
  const todosOcultos = block.objects.every((o) => o.hidden);
  const todosBloqueados = block.objects.every((o) => o.locked);
  const grupoElegido = ids.every((id) => comunes.selectedIds.includes(id));
  return (
    <div className="mb-1">
      <EnvoltorioArrastrable id={clave} linea={linea} nombre={textoGrupo} className="mb-0">
        <button
          type="button"
          aria-expanded={!cerrado}
          aria-label={`${cerrado ? "Abrir" : "Cerrar"} grupo de ${n} objetos`}
          title={cerrado ? "Abrir grupo" : "Cerrar grupo"}
          onClick={onToggleCerrado}
          className="shrink-0 rounded px-1 py-1 outline-none hover:bg-stone-200/70 focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          <SiteIcon
            name="chevronDown"
            className={`h-4 w-4 text-stone-500 transition-transform ${cerrado ? "-rotate-90" : ""}`}
          />
        </button>
        <BotonesFila
          nombre={textoGrupo}
          oculto={todosOcultos}
          bloqueado={todosBloqueados}
          elegida={grupoElegido}
          soloUno={comunes.soloUno}
          onToggleHidden={() => comunes.onSetHidden(ids, !todosOcultos)}
          onToggleLock={() => comunes.onToggleLock(ids, !todosBloqueados)}
          orden={{
            onSubir: () => comunes.onMoverBloque(clave, 1),
            onBajar: () => comunes.onMoverBloque(clave, -1),
            subirDeshabilitado: indice === 0,
            bajarDeshabilitado: indice === total - 1,
            nombreOrden: `grupo de ${n} objetos`,
          }}
        />
        <BotonPrincipal
          obj={block.objects[0]}
          elegida={grupoElegido}
          comunes={comunes}
          onAltFlecha={(dir) => comunes.onMoverBloque(clave, dir)}
          contenido={
            <>
              <SiteIcon name="layers" className="h-4 w-4 shrink-0 opacity-70" />
              <span className={`truncate ${todosOcultos ? "opacity-50" : ""}`}>{textoGrupo}</span>
            </>
          }
        />
      </EnvoltorioArrastrable>
      {!cerrado &&
        block.objects.map((obj, i) => (
          <FilaMiembro
            key={obj.id}
            obj={obj}
            indice={i}
            totalMiembros={n}
            linea={comunes.overKey === obj.id ? comunes.overPlacement : undefined}
            comunes={comunes}
          />
        ))}
    </div>
  );
}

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
  const [overInfo, setOverInfo] = useState<{
    key: string;
    placement: LayerPlacement;
    activeKey: string;
  } | null>(null);

  const blocks = layerBlocks(objects);
  const flat = aplanar(blocks, cerrados);

  // La línea va al borde del grupo destino (donde cae de verdad), salvo al
  // ordenar dentro del mismo grupo, donde va al borde de la fila destino.
  const lineaEfectiva = ((): { key: string; placement: LayerPlacement } | null => {
    if (!overInfo) return null;
    const overItem = flat.find((f) => f.key === overInfo.key);
    let gid: string | undefined;
    if (overItem?.kind === "group") gid = overItem.key.slice("grupo:".length);
    else if (overItem?.kind === "member")
      gid = objects.find((o) => o.id === overItem.key)?.groupId;
    if (!gid) return overInfo;
    const activeItem = flat.find((f) => f.key === overInfo.activeKey);
    const activeObj =
      activeItem?.kind === "member" ? objects.find((o) => o.id === activeItem.key) : undefined;
    if (activeObj?.groupId === gid) return overInfo;
    if (overInfo.placement === "above") return { key: `grupo:${gid}`, placement: "above" };
    const block = blocks.find((b) => b.kind === "group" && b.groupId === gid);
    if (!block || block.kind !== "group" || cerrados.includes(gid)) {
      return { key: `grupo:${gid}`, placement: "below" };
    }
    return { key: block.objects[block.objects.length - 1].id, placement: "below" };
  })();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function placementDe(activeKey: string, overKey: string): LayerPlacement {
    const ai = flat.findIndex((f) => f.key === activeKey);
    const oi = flat.findIndex((f) => f.key === overKey);
    return ai >= 0 && oi >= 0 && ai > oi ? "above" : "below";
  }

  function alArrastrarSobre(event: DragOverEvent) {
    if (!event.over) {
      setOverInfo(null);
      return;
    }
    const ak = String(event.active.id);
    const ok = String(event.over.id);
    setOverInfo(ak === ok ? null : { key: ok, placement: placementDe(ak, ok), activeKey: ak });
  }

  function alSoltar(event: DragEndEvent) {
    const ok = event.over ? String(event.over.id) : null;
    setOverInfo(null);
    if (!ok) return;
    const ak = String(event.active.id);
    if (ak === ok) return;
    const next = moveLayerBlockTo(objects, ak, ok, placementDe(ak, ok));
    if (next !== objects) onReorder(next);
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

  const comunes: Comunes = {
    selectedIds,
    soloUno: selectedIds.length === 1,
    editingId,
    onToggleSelect,
    onToggleLock,
    onSetHidden,
    onMoverBloque: (clave, dir) => {
      const next = moveLayerBlock(objects, clave, dir);
      if (next !== objects) onReorder(next);
    },
    onMoverMiembro: (id, dir) => {
      const next = moveLayerMember(objects, id, dir);
      if (next !== objects) onReorder(next);
    },
    empezarRenombre,
    campoRenombre,
    overKey: lineaEfectiva?.key ?? null,
    overPlacement: lineaEfectiva?.placement,
  };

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
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragOver={alArrastrarSobre}
        onDragEnd={alSoltar}
        onDragCancel={() => setOverInfo(null)}
      >
        <SortableContext items={flat.map((f) => f.key)} strategy={verticalListSortingStrategy}>
          {blocks.map((block, indice) =>
            block.kind === "group" ? (
              <FilaGrupo
                key={layerBlockKey(block)}
                block={block}
                indice={indice}
                total={blocks.length}
                cerrado={cerrados.includes(block.groupId)}
                onToggleCerrado={() =>
                  setCerrados((prev) =>
                    prev.includes(block.groupId)
                      ? prev.filter((g) => g !== block.groupId)
                      : [...prev, block.groupId],
                  )
                }
                linea={lineaEfectiva?.key === layerBlockKey(block) ? lineaEfectiva.placement : undefined}
                comunes={comunes}
              />
            ) : (
              <FilaSimple
                key={layerBlockKey(block)}
                block={block}
                indice={indice}
                total={blocks.length}
                linea={lineaEfectiva?.key === layerBlockKey(block) ? lineaEfectiva.placement : undefined}
                comunes={comunes}
              />
            ),
          )}
        </SortableContext>
      </DndContext>
      {objects.length === 0 && (
        <p className="px-2 py-3 text-xs text-stone-400">
          Todavía no hay objetos. Usá las herramientas del lienzo.
        </p>
      )}
    </>
  );
}
