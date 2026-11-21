"use client";

import { useRef, useState } from "react";

import { publishContent, saveDraft, setSitePublished } from "./actions";

type Service = { title: string; description: string };
type GalleryImage = { url: string; alt: string };
type Draft = {
  tagline: string;
  description: string;
  contact: { phone?: string; email?: string; address?: string };
  services: Service[];
  gallery: GalleryImage[];
};

const inputClass =
  "mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900";
const labelClass = "block text-xs text-stone-600";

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
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [sitePublished, setSitePublishedState] = useState(initialSitePublished);
  const [hasChanges, setHasChanges] = useState(initialHasChanges);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
    setHasChanges(true);
  }

  function updateContact(key: keyof Draft["contact"], value: string) {
    setDraft((d) => ({ ...d, contact: { ...d.contact, [key]: value } }));
    setHasChanges(true);
  }

  async function handleSave() {
    setSaving(true);
    setMessage("");
    const result = await saveDraft(hotelId, draft);
    setSaving(false);
    setMessage(result.ok ? "Borrador guardado." : result.error ?? "Error.");
  }

  async function handleUpload(file: File) {
    setMessage("Subiendo imagen…");
    const fd = new FormData();
    fd.append("hotelId", hotelId);
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const json = (await res.json()) as { url?: string; error?: string };
    if (json.url) {
      update("gallery", [...draft.gallery, { url: json.url, alt: "" }]);
      setMessage("Imagen subida.");
    } else {
      setMessage(json.error ?? "No se pudo subir.");
    }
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

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* ---- Formulario ---- */}
      <div className="space-y-6">
        <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-semibold uppercase text-stone-500">
            Datos del sitio
          </h2>
          <label className={labelClass}>
            Frase destacada (tagline)
            <input
              className={inputClass}
              value={draft.tagline}
              onChange={(e) => update("tagline", e.target.value)}
            />
          </label>
          <label className={labelClass}>
            Descripción
            <textarea
              rows={3}
              className={inputClass}
              value={draft.description}
              onChange={(e) => update("description", e.target.value)}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>
              Teléfono
              <input
                className={inputClass}
                value={draft.contact.phone ?? ""}
                onChange={(e) => updateContact("phone", e.target.value)}
              />
            </label>
            <label className={labelClass}>
              Email
              <input
                className={inputClass}
                value={draft.contact.email ?? ""}
                onChange={(e) => updateContact("email", e.target.value)}
              />
            </label>
            <label className={`${labelClass} sm:col-span-2`}>
              Dirección
              <input
                className={inputClass}
                value={draft.contact.address ?? ""}
                onChange={(e) => updateContact("address", e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              Servicios
            </h2>
            <button
              type="button"
              onClick={() =>
                update("services", [
                  ...draft.services,
                  { title: "", description: "" },
                ])
              }
              className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium hover:bg-stone-100"
            >
              Agregar
            </button>
          </div>

          {draft.services.map((service, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-stone-200 p-3">
              <input
                className={inputClass}
                placeholder="Título"
                value={service.title}
                onChange={(e) => {
                  const next = [...draft.services];
                  next[i] = { ...next[i], title: e.target.value };
                  update("services", next);
                }}
              />
              <input
                className={inputClass}
                placeholder="Descripción"
                value={service.description}
                onChange={(e) => {
                  const next = [...draft.services];
                  next[i] = { ...next[i], description: e.target.value };
                  update("services", next);
                }}
              />
              <button
                type="button"
                onClick={() =>
                  update(
                    "services",
                    draft.services.filter((_, idx) => idx !== i),
                  )
                }
                className="text-xs text-red-700 hover:underline"
              >
                Quitar
              </button>
            </div>
          ))}
        </section>

        <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              Galería
            </h2>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium hover:bg-stone-100"
            >
              Subir imagen
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUpload(file);
              }}
            />
          </div>

          {draft.gallery.map((image, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-stone-200 p-3">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt={image.alt}
                  className="h-12 w-16 rounded object-cover"
                />
                <input
                  className={inputClass}
                  placeholder="Texto alternativo"
                  value={image.alt}
                  onChange={(e) => {
                    const next = [...draft.gallery];
                    next[i] = { ...next[i], alt: e.target.value };
                    update("gallery", next);
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  update(
                    "gallery",
                    draft.gallery.filter((_, idx) => idx !== i),
                  )
                }
                className="text-xs text-red-700 hover:underline"
              >
                Quitar
              </button>
            </div>
          ))}
        </section>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-stone-700 disabled:opacity-50"
            >
              {saving ? "Guardando…" : "Guardar borrador"}
            </button>
            <button
              type="button"
              onClick={handlePublish}
              disabled={saving || !hasChanges}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-500 disabled:opacity-50"
            >
              Publicar cambios
            </button>
            <button
              type="button"
              onClick={handleToggleSite}
              disabled={saving}
              className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
            >
              {sitePublished ? "Despublicar sitio" : "Publicar sitio"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm text-stone-600">
            {hasChanges ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
                Cambios sin publicar
              </span>
            ) : (
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
                Todo publicado
              </span>
            )}
            <span
              className={
                sitePublished ? "text-emerald-700" : "text-stone-500"
              }
            >
              {sitePublished ? "Sitio visible al público" : "Sitio oculto"}
            </span>
            {message && <span>{message}</span>}
          </div>
        </div>
      </div>

      {/* ---- Vista previa en vivo ---- */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="border-b border-stone-200 bg-stone-50 px-4 py-2 text-xs font-medium uppercase text-stone-500">
          Vista previa
        </div>
        <div className="space-y-6 p-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{hotelName}</h1>
            {draft.tagline && (
              <p className="mt-1 text-lg text-stone-600">{draft.tagline}</p>
            )}
            {draft.description && (
              <p className="mt-2 text-sm text-stone-500">{draft.description}</p>
            )}
          </div>

          {draft.services.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold uppercase text-stone-500">
                Servicios
              </h2>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {draft.services.map((service, i) => (
                  <li key={i} className="rounded-lg border border-stone-200 p-3">
                    <p className="font-medium">{service.title || "Servicio"}</p>
                    {service.description && (
                      <p className="text-sm text-stone-500">
                        {service.description}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {draft.gallery.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold uppercase text-stone-500">
                Galería
              </h2>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {draft.gallery.map((image, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={i}
                    src={image.url}
                    alt={image.alt}
                    className="aspect-[3/2] w-full rounded object-cover"
                  />
                ))}
              </div>
            </div>
          )}

          {draft.contact.phone || draft.contact.email || draft.contact.address ? (
            <div>
              <h2 className="text-sm font-semibold uppercase text-stone-500">
                Contacto
              </h2>
              <p className="mt-1 text-sm text-stone-500">
                {[draft.contact.phone, draft.contact.email, draft.contact.address]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
