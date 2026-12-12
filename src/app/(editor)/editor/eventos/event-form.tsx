"use client";

import { useState } from "react";

import { AgendaFileUpload } from "@/components/agenda/agenda-file-upload";
import { EventPreviewCard } from "@/components/agenda/event-preview-card";
import { LocationMapButton } from "@/components/agenda/location-map";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { AGENDA_CATEGORIES } from "@/lib/agenda/display";

export type EventFormInitial = {
  title: string;
  summary: string;
  description: string;
  category: string;
  venueName: string;
  address: string;
  latitude: string;
  longitude: string;
  isFree: boolean;
  priceText: string;
  ticketUrl: string;
  social: Record<string, string>;
  videoUrl: string;
  contactName: string;
  contactWhatsapp: string;
  contactPhone: string;
  contactEmail: string;
  showWhatsapp: boolean;
  showPhone: boolean;
  showEmail: boolean;
  titleEn: string;
  summaryEn: string;
  descriptionEn: string;
};

const SOCIAL_FIELDS = [
  { name: "instagram", label: "Instagram" },
  { name: "facebook", label: "Facebook" },
  { name: "tiktok", label: "TikTok" },
  { name: "youtube", label: "YouTube" },
  { name: "spotify", label: "Spotify" },
  { name: "web", label: "Web" },
  { name: "whatsapp", label: "WhatsApp" },
] as const;

type OccurrenceRow = { starts: string; ends: string; note: string };

/**
 * Formulario de evento del portal del editor (alta y edición): datos,
 * ubicación con acceso a Google Maps, precio, entradas, redes, campos en
 * inglés opcionales y vista previa en vivo de la tarjeta del huésped.
 * En el alta permite cargar varias fechas; en la edición las fechas/fotos
 * se gestionan aparte (server actions puntuales).
 */
export function EventForm({
  initial,
  submitLabel,
  showOccurrences,
  formAction,
  children,
}: {
  initial: EventFormInitial;
  submitLabel: string;
  showOccurrences: boolean;
  formAction: (formData: FormData) => Promise<void>;
  children?: React.ReactNode;
}) {
  const [title, setTitle] = useState(initial.title);
  const [venueName, setVenueName] = useState(initial.venueName);
  const [isFree, setIsFree] = useState(initial.isFree);
  const [priceText, setPriceText] = useState(initial.priceText);
  const [address, setAddress] = useState(initial.address);
  const [videoUrl, setVideoUrl] = useState(initial.videoUrl);
  const [occurrences, setOccurrences] = useState<OccurrenceRow[]>([
    { starts: "", ends: "", note: "" },
  ]);

  return (
    <form action={formAction} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <input type="hidden" name="initialAddress" value={initial.address} />
      <input type="hidden" name="initialLatitude" value={initial.latitude} />
      <input type="hidden" name="initialLongitude" value={initial.longitude} />
      <div className="space-y-6">
        <Field label="Título">
          <input
            name="title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
            placeholder="Fiesta de la patria"
          />
        </Field>

        <Field label="Resumen corto" help="Una o dos líneas para la tarjeta.">
          <input
            name="summary"
            required
            defaultValue={initial.summary}
            className={inputClass}
          />
        </Field>

        <Field label="Descripción completa">
          <textarea
            name="description"
            required
            rows={6}
            defaultValue={initial.description}
            className={inputClass}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Categoría">
            <select name="category" defaultValue={initial.category} className={inputClass}>
              {AGENDA_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Lugar">
            <input
              name="venueName"
              required
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
              className={inputClass}
              placeholder="Plaza principal"
            />
          </Field>
        </div>

        <Field
          label="Dirección"
          help="Se muestra tal cual; con el botón abrís Google Maps para verificar el lugar. Al huésped le aparece «Cómo llegar desde tu ubicación»."
        >
          <div className="flex flex-wrap gap-2">
            <input
              name="address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={`${inputClass} min-w-0 flex-1`}
              placeholder="Calle y número"
            />
            <LocationMapButton
              label="Ver en el mapa"
              venueName={venueName}
              address={address}
            />
          </div>
        </Field>

        {/* Las coordenadas guardadas viajan ocultas; la ubicación se trabaja desde el botón de mapa de arriba. */}
        <input type="hidden" name="latitude" value={initial.latitude} />
        <input type="hidden" name="longitude" value={initial.longitude} />

        <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <label className="flex items-center gap-2 text-sm font-medium text-stone-900">
            <input
              type="checkbox"
              name="isFree"
              checked={isFree}
              onChange={(e) => setIsFree(e.target.checked)}
              className="h-4 w-4 accent-brand-800"
            />
            Es gratis
          </label>
          {!isFree && (
            <Field label="Precio (texto libre)" help="Ej.: $ 2.000 · Menores gratis">
              <input
                name="priceText"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                className={inputClass}
                placeholder="Precio de la entrada"
              />
            </Field>
          )}
        </div>

        <Field label="Link de entradas (opcional)">
          <input
            name="ticketUrl"
            defaultValue={initial.ticketUrl}
            className={inputClass}
            placeholder="https://…"
          />
        </Field>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">Redes y web</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {SOCIAL_FIELDS.map((f) => (
              <Field key={f.name} label={f.label}>
                <input
                  name={`social_${f.name}`}
                  defaultValue={initial.social[f.name] ?? ""}
                  className={inputClass}
                  placeholder="https://…"
                />
              </Field>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">
            Otros enlaces (hasta 3)
          </legend>
          {[1, 2, 3].map((n) => (
            <div key={n} className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <Field label={`Otro enlace ${n}: título`}>
                <input
                  name={`social_other_${n}_label`}
                  defaultValue={initial.social[`other_${n}_label`] ?? ""}
                  className={inputClass}
                  placeholder="Ej.: Prensa"
                />
              </Field>
              <Field label={`Otro enlace ${n}: URL`}>
                <input
                  name={`social_other_${n}`}
                  defaultValue={initial.social[`other_${n}`] ?? ""}
                  className={inputClass}
                  placeholder="https://…"
                />
              </Field>
            </div>
          ))}
        </fieldset>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">
            Video del evento
          </legend>
          <p className="text-xs text-stone-500">
            Se muestra en el detalle con un botón de reproducción (sin autoplay
            con sonido). Acepta YouTube, Vimeo o un archivo mp4/webm de hasta
            20 MB subido acá.
          </p>
          <Field label="Link de YouTube / Vimeo">
            <input
              name="videoUrl"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              className={inputClass}
              placeholder="https://www.youtube.com/watch?v=…"
            />
          </Field>
          <AgendaFileUpload
            fieldName="videoPathIgnored"
            label="…o subir un archivo de video (mp4/webm, máx. 20 MB)"
            accept="video/mp4,video/webm"
            kind="video"
            onChange={(_path, url) => setVideoUrl(url)}
          />
        </fieldset>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">
            Contacto del evento
          </legend>
          <p className="text-xs text-stone-500">
            Solo se muestra al público lo que tildás. Ojo: un email visible
            puede recibir spam.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre de contacto">
              <input
                name="contactName"
                defaultValue={initial.contactName}
                className={inputClass}
              />
            </Field>
            <Field label="Email">
              <input
                name="contactEmail"
                type="email"
                defaultValue={initial.contactEmail}
                className={inputClass}
                placeholder="eventos@example.com"
              />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name="showEmail" defaultChecked={initial.showEmail} className="h-4 w-4 accent-brand-800" />
                Mostrar al público
              </label>
            </Field>
            <Field label="WhatsApp (solo números)">
              <input
                name="contactWhatsapp"
                inputMode="tel"
                defaultValue={initial.contactWhatsapp}
                className={inputClass}
                placeholder="2215551234"
              />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name="showWhatsapp" defaultChecked={initial.showWhatsapp} className="h-4 w-4 accent-brand-800" />
                Mostrar al público
              </label>
            </Field>
            <Field label="Teléfono">
              <input
                name="contactPhone"
                inputMode="tel"
                defaultValue={initial.contactPhone}
                className={inputClass}
              />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name="showPhone" defaultChecked={initial.showPhone} className="h-4 w-4 accent-brand-800" />
                Mostrar al público
              </label>
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">
            En inglés (opcional)
          </legend>
          <p className="text-xs text-stone-500">
            Si quedan vacíos, la web muestra la versión en español.
          </p>
          <Field label="Título (EN)">
            <input name="titleEn" defaultValue={initial.titleEn} className={inputClass} />
          </Field>
          <Field label="Resumen (EN)">
            <input name="summaryEn" defaultValue={initial.summaryEn} className={inputClass} />
          </Field>
          <Field label="Descripción (EN)">
            <textarea
              name="descriptionEn"
              rows={4}
              defaultValue={initial.descriptionEn}
              className={inputClass}
            />
          </Field>
        </fieldset>

        {showOccurrences && (
          <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
            <legend className="px-1 text-sm font-medium text-stone-900">Fechas</legend>
            <p className="text-xs text-stone-500">
              Agregá una fila por fecha o función. Podés sumar más después.
            </p>
            {occurrences.map((occ, i) => (
              <div key={i} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <label className="text-xs text-stone-600">
                  Desde
                  <input
                    type="datetime-local"
                    name="occStarts"
                    value={occ.starts}
                    onChange={(e) =>
                      setOccurrences((rows) =>
                        rows.map((r, j) => (j === i ? { ...r, starts: e.target.value } : r)),
                      )
                    }
                    className={`${inputClass} mt-1`}
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Hasta
                  <input
                    type="datetime-local"
                    name="occEnds"
                    value={occ.ends}
                    onChange={(e) =>
                      setOccurrences((rows) =>
                        rows.map((r, j) => (j === i ? { ...r, ends: e.target.value } : r)),
                      )
                    }
                    className={`${inputClass} mt-1`}
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Nota (opcional)
                  <input
                    name="occNotes"
                    value={occ.note}
                    onChange={(e) =>
                      setOccurrences((rows) =>
                        rows.map((r, j) => (j === i ? { ...r, note: e.target.value } : r)),
                      )
                    }
                    className={`${inputClass} mt-1`}
                    placeholder="Función 20 h"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setOccurrences((rows) => rows.filter((_, j) => j !== i))
                  }
                  disabled={occurrences.length === 1}
                  className="self-end rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-red-700 transition-colors hover:bg-red-50 disabled:opacity-40"
                >
                  Quitar
                </button>
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setOccurrences((rows) => [...rows, { starts: "", ends: "", note: "" }])
              }
            >
              Agregar otra fecha
            </Button>
          </fieldset>
        )}

        {children}

        <Button type="submit">{submitLabel}</Button>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
        <h2 className="text-sm font-semibold text-stone-900">Vista previa</h2>
        <p className="text-xs text-stone-500">
          Así se ve la tarjeta en la agenda del huésped (la foto se suma después de guardar).
        </p>
        <EventPreviewCard
          title={title}
          venueName={venueName}
          isFree={isFree}
          priceText={isFree ? null : priceText}
          nextDateText={
            occurrences[0]?.starts
              ? new Date(occurrences[0].starts).toLocaleString("es-AR")
              : null
          }
          footer={
            <LocationMapButton
              label="Ver ubicación"
              venueName={venueName}
              address={address}
              latitude={initial.latitude ? Number(initial.latitude) : null}
              longitude={initial.longitude ? Number(initial.longitude) : null}
            />
          }
        />
      </aside>
    </form>
  );
}
