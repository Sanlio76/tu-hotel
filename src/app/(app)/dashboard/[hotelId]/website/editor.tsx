"use client";

import { useState } from "react";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import { publishContent, saveDraft, setSitePublished } from "./actions";
import { CanvasEditor, type CanvasObject } from "./canvas-editor";

type Theme = { primary: string; accent: string; background: string; text: string; font: string };
type Block = { type: string; content: unknown; id?: string };
type Draft = { theme: Theme; blocks: Block[] };

const inputClass =
  "mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900";
const labelClass = "block text-xs text-stone-600";

const BLOCK_TYPES = [
  { type: "hero", label: "Portada" },
  { type: "canvas", label: "Lienzo" },
  { type: "text", label: "Texto" },
  { type: "services", label: "Servicios" },
  { type: "gallery", label: "Galería" },
  { type: "rooms", label: "Habitaciones" },
  { type: "contact", label: "Contacto" },
];

function newId(): string {
  return Math.random().toString(36).slice(2, 9);
}

function emptyBlock(type: string): Block {
  switch (type) {
    case "hero":
      return { type, id: newId(), content: { es: { subtitle: "", body: "" } } };
    case "canvas":
      return {
        type,
        id: newId(),
        content: { width: 1000, height: 700, background: "#f8f4eb", objects: [] },
      };
    case "text":
      return { type, id: newId(), content: { es: { title: "", body: "" } } };
    case "services":
      return { type, id: newId(), content: { es: [] } };
    case "gallery":
      return { type, id: newId(), content: [] };
    case "contact":
      return { type, id: newId(), content: {} };
    default:
      return { type, id: newId(), content: {} };
  }
}

function LayerItem({
  id,
  label,
  selected,
  onSelect,
  onRemove,
}: {
  id: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <li ref={setNodeRef} style={style}>
      <div
        className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-sm transition-colors ${
          selected ? "bg-brand-100 text-brand-900" : "text-stone-600 hover:bg-stone-100"
        }`}
      >
        <button
          type="button"
          className="cursor-grab touch-none text-stone-400 hover:text-stone-700"
          aria-label="Arrastrar"
          {...attributes}
          {...listeners}
        >
          ⠿
        </button>
        <button type="button" onClick={onSelect} className="flex-1 truncate text-left">
          {label}
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="rounded px-1 text-xs text-red-700 hover:bg-red-50"
          aria-label="Eliminar"
        >
          ✕
        </button>
      </div>
    </li>
  );
}

export function WebsiteEditor({
  hotelId,
  hotelName,
  initialDraft,
  sitePublished: initialSitePublished,
  hasChanges: initialHasChanges,
}: {
  hotelId: string;
  hotelName: string;
  initialDraft: Draft;
  sitePublished: boolean;
  hasChanges: boolean;
}) {
  const [draft, setDraft] = useState<Draft>(() => ({
    ...initialDraft,
    blocks: initialDraft.blocks.map((b) => (b.id ? b : { ...b, id: newId() })),
  }));
  const [sitePublished, setSitePublishedState] = useState(initialSitePublished);
  const [hasChanges, setHasChanges] = useState(initialHasChanges);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [lang, setLang] = useState<"es" | "en">("es");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(0);

  function setBlocks(blocks: Block[]) {
    setDraft((d) => ({ ...d, blocks }));
    setHasChanges(true);
  }

  function setTheme(patch: Partial<Theme>) {
    setDraft((d) => ({ ...d, theme: { ...d.theme, ...patch } }));
    setHasChanges(true);
  }

  function setBlockContent(i: number, content: unknown) {
    const blocks = [...draft.blocks];
    blocks[i] = { ...blocks[i], content };
    setBlocks(blocks);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = draft.blocks.findIndex((b) => b.id === active.id);
      const newIndex = draft.blocks.findIndex((b) => b.id === over.id);
      if (oldIndex >= 0 && newIndex >= 0) {
        setBlocks(arrayMove(draft.blocks, oldIndex, newIndex));
        setSelectedIndex(newIndex);
      }
    }
  }

  function remove(i: number) {
    setBlocks(draft.blocks.filter((_, idx) => idx !== i));
    setSelectedIndex((sel) => (sel === i ? null : sel !== null && sel > i ? sel - 1 : sel));
  }

  function add(type: string) {
    const next = [...draft.blocks, emptyBlock(type)];
    setBlocks(next);
    setSelectedIndex(next.length - 1);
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
    const result = await publishContent(hotelId);
    setSaving(false);
    if (result.ok) {
      setHasChanges(false);
      setMessage("Publicado: los cambios ya se ven en la web.");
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

  async function handleUpload(file: File, blockIndex: number) {
    setMessage("Subiendo imagen…");
    const fd = new FormData();
    fd.append("hotelId", hotelId);
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const json = (await res.json()) as { url?: string; error?: string };
    if (json.url) {
      const block = draft.blocks[blockIndex];
      const images = (block.content as unknown) as { url: string; alt: string }[];
      setBlockContent(blockIndex, [...images, { url: json.url, alt: "" }]);
      setMessage("Imagen subida.");
    } else {
      setMessage(json.error ?? "No se pudo subir.");
    }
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

  const selectedBlock = selectedIndex !== null ? draft.blocks[selectedIndex] : null;

  return (
    <div className="flex h-[calc(100vh-9rem)] min-h-[560px] flex-col overflow-hidden rounded-xl border border-stone-200 bg-white">
      {/* Barra superior */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-stone-200 bg-stone-50 px-3 py-2">
        <span className="mr-1 text-[11px] font-semibold uppercase text-stone-400">Insertar</span>
        {BLOCK_TYPES.map((bt) => (
          <button
            key={bt.type}
            type="button"
            onClick={() => add(bt.type)}
            className="rounded-md border border-stone-300 bg-white px-2 py-1 text-xs font-medium hover:bg-stone-100"
          >
            + {bt.label}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={() => setLang("es")} className={`rounded-md px-2 py-1 text-xs ${lang === "es" ? "bg-brand-800 text-white" : "text-stone-600 hover:bg-stone-200"}`}>ES</button>
          <button type="button" onClick={() => setLang("en")} className={`rounded-md px-2 py-1 text-xs ${lang === "en" ? "bg-brand-800 text-white" : "text-stone-600 hover:bg-stone-200"}`}>EN</button>
          <span className="mx-1 h-4 w-px bg-stone-300" />
          <button type="button" onClick={() => setViewport("desktop")} className={`rounded-md px-2 py-1 text-xs ${viewport === "desktop" ? "bg-brand-800 text-white" : "text-stone-600 hover:bg-stone-200"}`}>Escritorio</button>
          <button type="button" onClick={() => setViewport("mobile")} className={`rounded-md px-2 py-1 text-xs ${viewport === "mobile" ? "bg-brand-800 text-white" : "text-stone-600 hover:bg-stone-200"}`}>Celular</button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Capas (izquierda) */}
        <aside className="flex w-44 shrink-0 flex-col border-r border-stone-200">
          <p className="border-b border-stone-200 px-3 py-2 text-[11px] font-semibold uppercase text-stone-400">Capas</p>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={draft.blocks.map((b) => b.id!)} strategy={verticalListSortingStrategy}>
              <ul className="flex-1 space-y-0.5 overflow-y-auto p-2">
                {draft.blocks.map((block, i) => (
                  <LayerItem
                    key={block.id}
                    id={block.id!}
                    label={BLOCK_TYPES.find((bt) => bt.type === block.type)?.label ?? block.type}
                    selected={i === selectedIndex}
                    onSelect={() => setSelectedIndex(i)}
                    onRemove={() => remove(i)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        </aside>

        {/* Lienzo (centro) */}
        <div className="flex-1 overflow-auto bg-stone-200/60">
          <div className={viewport === "mobile" ? "mx-auto my-6 w-[390px]" : "mx-auto my-6 max-w-5xl"}>
            <div
              className="space-y-6 p-6"
              style={{
                backgroundColor: draft.theme.background,
                color: draft.theme.text,
                fontFamily: draft.theme.font === "serif" ? 'Georgia, "Times New Roman", serif' : undefined,
              }}
            >
              {draft.blocks.map((block, i) => (
                <div
                  key={block.id}
                  onClick={() => setSelectedIndex(i)}
                  className={`cursor-pointer rounded-md transition-shadow ${i === selectedIndex ? "ring-2 ring-brand-600 ring-offset-2" : "hover:ring-1 hover:ring-stone-300"}`}
                >
                  {block.type === "canvas" ? (
                    <CanvasEditor
                      width={(block.content as { width?: number }).width ?? 1000}
                      height={(block.content as { height?: number }).height ?? 700}
                      background={(block.content as { background?: string }).background ?? "#f8f4eb"}
                      objects={(block.content as { objects?: CanvasObject[] }).objects ?? []}
                      onChange={(objects) => setBlockContent(i, { ...(block.content as object), objects })}
                      onUpload={uploadFile}
                    />
                  ) : (
                    <div className="p-1">
                      <BlockPreview block={block} hotelName={hotelName} lang={lang} />
                    </div>
                  )}
                </div>
              ))}
              {draft.blocks.length === 0 && (
                <p className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-sm text-stone-500">
                  No hay bloques. Usá &quot;Insertar&quot; arriba para agregar contenido.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Propiedades (derecha) */}
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-stone-200">
          <p className="border-b border-stone-200 px-3 py-2 text-[11px] font-semibold uppercase text-stone-400">Propiedades</p>
          <div className="space-y-5 p-4">
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase text-stone-500">Tema</h3>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-stone-600">Principal
                  <input type="color" value={draft.theme.primary} onChange={(e) => setTheme({ primary: e.target.value })} className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300" />
                </label>
                <label className="text-xs text-stone-600">Acento
                  <input type="color" value={draft.theme.accent} onChange={(e) => setTheme({ accent: e.target.value })} className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300" />
                </label>
                <label className="text-xs text-stone-600">Fondo
                  <input type="color" value={draft.theme.background} onChange={(e) => setTheme({ background: e.target.value })} className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300" />
                </label>
                <label className="text-xs text-stone-600">Texto
                  <input type="color" value={draft.theme.text} onChange={(e) => setTheme({ text: e.target.value })} className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300" />
                </label>
              </div>
              <label className="mt-2 block text-xs text-stone-600">Tipografía
                <select value={draft.theme.font} onChange={(e) => setTheme({ font: e.target.value })} className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900">
                  <option value="sans">Sin serif (moderna)</option>
                  <option value="serif">Con serif (clásica)</option>
                </select>
              </label>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase text-stone-500">Bloque seleccionado</h3>
              {selectedBlock ? (
                <BlockEditor
                  block={selectedBlock}
                  lang={lang}
                  onChange={(content) => selectedIndex !== null && setBlockContent(selectedIndex, content)}
                  onUpload={(file) => selectedIndex !== null && handleUpload(file, selectedIndex)}
                />
              ) : (
                <p className="text-sm text-stone-500">Seleccioná un bloque de la lista.</p>
              )}
            </section>

            <div className="space-y-2 border-t border-stone-200 pt-4">
              <button type="button" onClick={handleSave} disabled={saving} className="w-full rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
                {saving ? "Guardando…" : "Guardar borrador"}
              </button>
              <button type="button" onClick={handlePublish} disabled={saving || !hasChanges} className="w-full rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50">
                Publicar cambios
              </button>
              <button type="button" onClick={handleToggleSite} disabled={saving} className="w-full rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium hover:bg-stone-100">
                {sitePublished ? "Despublicar sitio" : "Publicar sitio"}
              </button>
              <div className="pt-1 text-center text-xs text-stone-600">
                {hasChanges ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-800">Cambios sin publicar</span>
                ) : (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-medium text-emerald-800">Todo publicado</span>
                )}
                {message && <p className="mt-2">{message}</p>}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function BlockEditor({
  block,
  lang,
  onChange,
  onUpload,
}: {
  block: Block;
  lang: "es" | "en";
  onChange: (content: unknown) => void;
  onUpload: (file: File) => void;
}) {
  switch (block.type) {
    case "canvas": {
      return (
        <p className="text-sm text-stone-500">
          Los objetos de este lienzo se editan directamente sobre él, en el área
          central. Usá &quot;+ Texto&quot; e &quot;+ Imagen&quot; y arrastralos.
        </p>
      );
    }
    case "hero":
    case "text": {
      const content = block.content as Record<string, unknown>;
      const current = (content[lang] ?? content.es ?? {}) as {
        subtitle?: string;
        body?: string;
        title?: string;
      };
      const setLocal = (patch: Record<string, unknown>) =>
        onChange({ ...content, [lang]: { ...current, ...patch } });
      const isHero = block.type === "hero";
      return (
        <div className="space-y-2">
          {!isHero && (
            <label className={labelClass}>
              Título
              <input className={inputClass} value={current.title ?? ""} onChange={(e) => setLocal({ title: e.target.value })} />
            </label>
          )}
          <label className={labelClass}>
            {isHero ? "Frase destacada" : "Texto"}
            <input className={inputClass} value={current.subtitle ?? ""} onChange={(e) => setLocal({ subtitle: e.target.value })} />
          </label>
          <label className={labelClass}>
            Descripción
            <textarea rows={3} className={inputClass} value={current.body ?? ""} onChange={(e) => setLocal({ body: e.target.value })} />
          </label>
        </div>
      );
    }

    case "services": {
      const content = block.content as Record<string, unknown>;
      const items = ((content[lang] ?? content.es) as unknown ?? []) as { title: string; description: string }[];
      const setItems = (next: { title: string; description: string }[]) =>
        onChange({ ...content, [lang]: next });
      return (
        <div className="space-y-2">
          {items.map((item, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-stone-200 p-3">
              <input className={inputClass} placeholder="Título" value={item.title} onChange={(e) => {
                const next = [...items];
                next[i] = { ...next[i], title: e.target.value };
                setItems(next);
              }} />
              <input className={inputClass} placeholder="Descripción" value={item.description} onChange={(e) => {
                const next = [...items];
                next[i] = { ...next[i], description: e.target.value };
                setItems(next);
              }} />
              <button type="button" onClick={() => setItems(items.filter((_, idx) => idx !== i))} className="text-xs text-red-700 hover:underline">Quitar</button>
            </div>
          ))}
          <button type="button" onClick={() => setItems([...items, { title: "", description: "" }])} className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium hover:bg-stone-100">Agregar servicio</button>
        </div>
      );
    }

    case "gallery": {
      const images = (block.content as unknown) as { url: string; alt: string }[];
      return (
        <div className="space-y-2">
          {images.map((image, i) => (
            <div key={i} className="flex items-center gap-3 rounded-lg border border-stone-200 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt={image.alt} className="h-10 w-14 rounded object-cover" />
              <input className={inputClass} placeholder="Texto alternativo" value={image.alt} onChange={(e) => {
                const next = [...images];
                next[i] = { ...next[i], alt: e.target.value };
                onChange(next as unknown as Record<string, unknown>);
              }} />
              <button type="button" onClick={() => onChange(images.filter((_, idx) => idx !== i) as unknown as Record<string, unknown>)} className="text-xs text-red-700 hover:underline">Quitar</button>
            </div>
          ))}
          <label className="inline-block cursor-pointer rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium hover:bg-stone-100">
            Subir imagen
            <input type="file" accept="image/*" className="hidden" onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUpload(file);
            }} />
          </label>
        </div>
      );
    }

    case "contact": {
      const c = block.content as { phone?: string; email?: string; address?: string };
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={labelClass}>Teléfono<input className={inputClass} value={c.phone ?? ""} onChange={(e) => onChange({ ...c, phone: e.target.value })} /></label>
          <label className={labelClass}>Email<input className={inputClass} value={c.email ?? ""} onChange={(e) => onChange({ ...c, email: e.target.value })} /></label>
          <label className={`${labelClass} sm:col-span-2`}>Dirección<input className={inputClass} value={c.address ?? ""} onChange={(e) => onChange({ ...c, address: e.target.value })} /></label>
        </div>
      );
    }

    case "rooms":
      return <p className="text-sm text-stone-500">Las habitaciones se muestran automáticamente desde el inventario.</p>;

    default:
      return null;
  }
}

function BlockPreview({ block, hotelName, lang }: { block: Block; hotelName: string; lang: "es" | "en" }) {
  switch (block.type) {
    case "canvas": {
      const content = block.content as {
        width: number;
        height: number;
        background: string;
        objects: CanvasObject[];
      };
      const w = content.width ?? 1000;
      const h = content.height ?? 700;
      return (
        <div
          style={{
            containerType: "inline-size",
            position: "relative",
            width: "100%",
            aspectRatio: `${w} / ${h}`,
            backgroundColor: content.background ?? "#f8f4eb",
            overflow: "hidden",
            borderRadius: 8,
          }}
        >
          {(content.objects ?? []).map((obj) => (
            <div
              key={obj.id}
              style={{
                position: "absolute",
                left: `${(obj.x / w) * 100}%`,
                top: `${(obj.y / h) * 100}%`,
                width: `${(obj.w / w) * 100}%`,
                height: `${(obj.h / h) * 100}%`,
              }}
            >
              {obj.type === "text" ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent:
                      obj.align === "center" ? "center" : obj.align === "right" ? "flex-end" : "flex-start",
                    height: "100%",
                    color: obj.color,
                    fontSize: `${((obj.fontSize ?? 24) / w) * 100}cqw`,
                    fontWeight: obj.bold ? 700 : 400,
                    textAlign: obj.align,
                    lineHeight: 1.2,
                    whiteSpace: "pre-wrap",
                    overflow: "hidden",
                  }}
                >
                  {obj.text}
                </div>
              ) : obj.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={obj.url} alt={obj.alt ?? ""} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : null}
            </div>
          ))}
        </div>
      );
    }
    case "hero": {
      const content = block.content as Record<string, unknown>;
      const cur = (content[lang] ?? content.es ?? {}) as { subtitle?: string; body?: string };
      return (
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{hotelName}</h1>
          {cur.subtitle && <p className="mt-1 text-lg text-stone-600">{cur.subtitle}</p>}
          {cur.body && <p className="mt-2 text-sm text-stone-500">{cur.body}</p>}
        </div>
      );
    }
    case "text": {
      const content = block.content as Record<string, unknown>;
      const cur = (content[lang] ?? content.es ?? {}) as { title?: string; body?: string };
      return (
        <div>
          {cur.title && <h2 className="text-lg font-semibold">{cur.title}</h2>}
          {cur.body && <p className="text-sm text-stone-500">{cur.body}</p>}
        </div>
      );
    }
    case "services": {
      const content = block.content as Record<string, unknown>;
      const items = ((content[lang] ?? content.es) as unknown ?? []) as { title: string; description: string }[];
      return (
        <div>
          <h2 className="text-sm font-semibold uppercase text-stone-500">Servicios</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {items.map((s, i) => (
              <li key={i} className="rounded-lg border border-stone-200 p-3">
                <p className="font-medium">{s.title || "Servicio"}</p>
                {s.description && <p className="text-sm text-stone-500">{s.description}</p>}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case "gallery": {
      const images = (block.content as unknown) as { url: string; alt: string }[];
      return (
        <div>
          <h2 className="text-sm font-semibold uppercase text-stone-500">Galería</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {images.map((image, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={image.url} alt={image.alt} className="aspect-[3/2] w-full rounded object-cover" />
            ))}
          </div>
        </div>
      );
    }
    case "rooms":
      return (
        <div>
          <h2 className="text-sm font-semibold uppercase text-stone-500">Habitaciones</h2>
          <p className="text-sm text-stone-400">(disponibilidad y reserva)</p>
        </div>
      );
    case "contact": {
      const c = block.content as { phone?: string; email?: string; address?: string };
      const line = [c.phone, c.email, c.address].filter(Boolean).join(" · ");
      if (!line) return null;
      return (
        <div>
          <h2 className="text-sm font-semibold uppercase text-stone-500">Contacto</h2>
          <p className="mt-1 text-sm text-stone-500">{line}</p>
        </div>
      );
    }
    default:
      return null;
  }
}
