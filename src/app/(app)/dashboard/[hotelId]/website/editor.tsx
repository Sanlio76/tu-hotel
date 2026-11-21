"use client";

import { useState } from "react";

import type { WebsiteContent } from "@/lib/website";

import { publishContent, saveDraft, setSitePublished } from "./actions";
import { CanvasEditor } from "./canvas-editor";

const inputClass =
  "mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900";

export function WebsiteEditor({
  hotelId,
  initialDraft,
  sitePublished: initialSitePublished,
  hasChanges: initialHasChanges,
}: {
  hotelId: string;
  initialDraft: WebsiteContent;
  sitePublished: boolean;
  hasChanges: boolean;
}) {
  const [draft, setDraft] = useState<WebsiteContent>(initialDraft);
  const [sitePublished, setSitePublishedState] = useState(initialSitePublished);
  const [hasChanges, setHasChanges] = useState(initialHasChanges);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  function setTheme(patch: Partial<WebsiteContent["theme"]>) {
    setDraft((d) => ({ ...d, theme: { ...d.theme, ...patch } }));
    setHasChanges(true);
  }

  function setCanvas(patch: Partial<WebsiteContent["canvas"]>) {
    setDraft((d) => ({ ...d, canvas: { ...d.canvas, ...patch } }));
    setHasChanges(true);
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
        <span className="text-[11px] font-semibold uppercase text-stone-400">Lienzo</span>
        <label className="flex items-center gap-1 text-xs text-stone-600">
          Ancho
          <input
            type="number"
            min={400}
            max={2000}
            step={10}
            value={draft.canvas.width}
            onChange={(e) => setCanvas({ width: Number(e.target.value) || 1000 })}
            className="w-20 rounded border border-stone-300 px-2 py-1 text-xs"
          />
        </label>
        <label className="flex items-center gap-1 text-xs text-stone-600">
          Alto
          <input
            type="number"
            min={400}
            max={4000}
            step={10}
            value={draft.canvas.height}
            onChange={(e) => setCanvas({ height: Number(e.target.value) || 1600 })}
            className="w-20 rounded border border-stone-300 px-2 py-1 text-xs"
          />
        </label>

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
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-50"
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

      <div className="flex flex-1 overflow-hidden">
        {/* Lienzo central */}
        <div className="flex-1 overflow-auto bg-stone-200/60 p-6">
          <div className="mx-auto w-fit">
            <CanvasEditor
              width={draft.canvas.width}
              height={draft.canvas.height}
              background={draft.canvas.background}
              objects={draft.canvas.objects}
              onChange={(objects) => setCanvas({ objects })}
              onUpload={uploadFile}
            />
          </div>
        </div>

        {/* Propiedades (derecha) */}
        <aside className="flex w-64 shrink-0 flex-col overflow-y-auto border-l border-stone-200">
          <p className="border-b border-stone-200 px-3 py-2 text-[11px] font-semibold uppercase text-stone-400">
            Propiedades
          </p>
          <div className="space-y-5 p-4">
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase text-stone-500">Tema</h3>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-stone-600">
                  Principal
                  <input
                    type="color"
                    value={draft.theme.primary}
                    onChange={(e) => setTheme({ primary: e.target.value })}
                    className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300"
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Acento
                  <input
                    type="color"
                    value={draft.theme.accent}
                    onChange={(e) => setTheme({ accent: e.target.value })}
                    className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300"
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Texto
                  <input
                    type="color"
                    value={draft.theme.text}
                    onChange={(e) => setTheme({ text: e.target.value })}
                    className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300"
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Fondo
                  <input
                    type="color"
                    value={draft.canvas.background}
                    onChange={(e) => setCanvas({ background: e.target.value })}
                    className="mt-1 h-8 w-full cursor-pointer rounded border border-stone-300"
                  />
                </label>
              </div>
              <label className="mt-2 block text-xs text-stone-600">
                Tipografía
                <select
                  value={draft.theme.font}
                  onChange={(e) => setTheme({ font: e.target.value })}
                  className={inputClass}
                >
                  <option value="sans">Sin serif (moderna)</option>
                  <option value="serif">Con serif (clásica)</option>
                </select>
              </label>
            </section>

            <div className="space-y-2 border-t border-stone-200 pt-4 text-center text-xs text-stone-600">
              {hasChanges ? (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-800">
                  Cambios sin publicar
                </span>
              ) : (
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-medium text-emerald-800">
                  Todo publicado
                </span>
              )}
              <p className={sitePublished ? "text-emerald-700" : "text-stone-500"}>
                {sitePublished ? "Sitio visible al público" : "Sitio oculto"}
              </p>
              {message && <p>{message}</p>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
