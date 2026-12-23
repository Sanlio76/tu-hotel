"use client";

import { useState } from "react";

import { AgendaFileUpload } from "@/components/agenda/agenda-file-upload";
import { EventPreviewCard } from "@/components/agenda/event-preview-card";
import { LocationMapButton } from "@/components/agenda/location-map";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

// Alta de evento completa (sin acortar): mismos campos, solo presentación nueva.
const inputClass =
  "mt-1 block min-h-[var(--adm-control-h,44px)] w-full rounded-[var(--adm-radius-btn,12px)] border border-[var(--adm-line,#E4E4DF)] bg-white px-3 py-2 text-base text-[var(--adm-ink,#1C2624)] outline-none focus:border-[var(--adm-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:text-sm";
import { SearchSelect } from "@/components/ui/search-select";
import { AGENDA_CATEGORIES } from "@/lib/agenda/display";

type OccurrenceRow = { starts: string; ends: string; note: string };

/**
 * Formulario de «Nuevo evento» del admin global (tab propio): carga asistida
 * en nombre de un organizador, con vista previa en vivo de la tarjeta tal
 * como la va a ver el huésped (la foto se suma después desde el detalle).
 */
export function NewEventForm({
  organizers,
  formAction,
}: {
  organizers: Array<{ id: string; name: string; kind: string; city: string }>;
  formAction: (formData: FormData) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [venueName, setVenueName] = useState("");
  const [address, setAddress] = useState("");
  const [isFree, setIsFree] = useState(false);
  const [priceText, setPriceText] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [occurrences, setOccurrences] = useState<OccurrenceRow[]>([
    { starts: "", ends: "", note: "" },
  ]);

  return (
    <form action={formAction} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6">
        <Field label="Organizador">
          <SearchSelect
            name="organizerId"
            required
            placeholder="Elegí un organizador…"
            aria-label="Organizador del evento"
            options={organizers.map((o) => ({
              value: o.id,
              label: o.name,
              description: `${o.kind === "municipal" ? "Municipal" : "Privado"} · ${o.city}`,
              keywords: `${o.name} ${o.city}`,
            }))}
          />
        </Field>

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
          <input name="summary" required className={inputClass} />
        </Field>

        <Field label="Descripción completa">
          <textarea name="description" required rows={6} className={inputClass} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Categoría">
            <select name="category" defaultValue="otro" className={inputClass}>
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
          help="El botón muestra el mapa acá mismo, sin salir del sistema; el huésped llega desde su ubicación con «Cómo llegar»."
        >
          <div className="flex flex-wrap gap-2">
            <input
              name="address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={`${inputClass} min-w-0 flex-1`}
              placeholder="Calle y número, ciudad"
            />
            <LocationMapButton
              label="Ver en el mapa"
              venueName={venueName}
              address={address}
            />
          </div>
        </Field>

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
          <input name="ticketUrl" className={inputClass} placeholder="https://…" />
        </Field>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">Redes y web</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Instagram">
              <input name="social_instagram" className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="Facebook">
              <input name="social_facebook" className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="TikTok">
              <input name="social_tiktok" className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="YouTube">
              <input name="social_youtube" className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="Spotify">
              <input name="social_spotify" className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="Web">
              <input name="social_web" className={inputClass} placeholder="https://…" />
            </Field>
            <Field label="WhatsApp">
              <input name="social_whatsapp" className={inputClass} placeholder="https://wa.me/…" />
            </Field>
          </div>
          {[1, 2, 3].map((n) => (
            <div key={n} className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <Field label={`Otro enlace ${n}: título`}>
                <input name={`social_other_${n}_label`} className={inputClass} placeholder="Ej.: Prensa" />
              </Field>
              <Field label={`Otro enlace ${n}: URL`}>
                <input name={`social_other_${n}`} className={inputClass} placeholder="https://…" />
              </Field>
            </div>
          ))}
        </fieldset>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">Video del evento</legend>
          <p className="text-xs text-stone-500">
            Se muestra en el detalle con un botón de reproducción. Acepta
            YouTube, Vimeo o un archivo mp4/webm de hasta 20 MB subido acá.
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
          <legend className="px-1 text-sm font-medium text-stone-900">Contacto del evento</legend>
          <p className="text-xs text-stone-500">
            Solo se muestra al público lo que tildás. Ojo: un email visible
            puede recibir spam.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre de contacto">
              <input name="contactName" className={inputClass} />
            </Field>
            <Field label="Email">
              <input name="contactEmail" type="email" className={inputClass} placeholder="eventos@example.com" />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name="showEmail" className="h-4 w-4 accent-brand-800" />
                Mostrar al público
              </label>
            </Field>
            <Field label="WhatsApp (solo números)">
              <input name="contactWhatsapp" inputMode="tel" className={inputClass} placeholder="2215551234" />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name="showWhatsapp" className="h-4 w-4 accent-brand-800" />
                Mostrar al público
              </label>
            </Field>
            <Field label="Teléfono">
              <input name="contactPhone" inputMode="tel" className={inputClass} />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name="showPhone" className="h-4 w-4 accent-brand-800" />
                Mostrar al público
              </label>
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">Fechas</legend>
          <p className="text-xs text-stone-500">
            Una fila por fecha o función (mínimo una). Podés sumar más después.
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
                onClick={() => setOccurrences((rows) => rows.filter((_, j) => j !== i))}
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

        <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <legend className="px-1 text-sm font-medium text-stone-900">
            En inglés (opcional)
          </legend>
          <p className="text-xs text-stone-500">
            Si quedan vacíos, la web muestra la versión en español.
          </p>
          <Field label="Título (EN)">
            <input name="titleEn" className={inputClass} />
          </Field>
          <Field label="Resumen (EN)">
            <input name="summaryEn" className={inputClass} />
          </Field>
          <Field label="Descripción (EN)">
            <textarea name="descriptionEn" rows={4} className={inputClass} />
          </Field>
        </fieldset>

        <Button type="submit">Crear evento en borrador</Button>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
        <h2 className="text-sm font-semibold text-stone-900">Vista previa</h2>
        <p className="text-xs text-stone-500">
          Así se ve la tarjeta en la agenda del huésped. La foto se suma después
          desde el detalle del evento.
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
            />
          }
        />
      </aside>
    </form>
  );
}
