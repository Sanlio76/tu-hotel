"use client";

import { useState } from "react";

import { EventPreviewCard } from "@/components/agenda/event-preview-card";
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
  titleEn: string;
  summaryEn: string;
  descriptionEn: string;
};

const SOCIAL_FIELDS = [
  { name: "instagram", label: "Instagram" },
  { name: "facebook", label: "Facebook" },
  { name: "tiktok", label: "TikTok" },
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
  const [occurrences, setOccurrences] = useState<OccurrenceRow[]>([
    { starts: "", ends: "", note: "" },
  ]);

  const mapsQuery = encodeURIComponent(
    [venueName, address].filter(Boolean).join(" "),
  );

  return (
    <form action={formAction} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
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
          help="Se muestra tal cual; el botón abre Google Maps para copiar las coordenadas."
        >
          <div className="flex flex-wrap gap-2">
            <input
              name="address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={`${inputClass} min-w-0 flex-1`}
              placeholder="Calle y número"
            />
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100"
            >
              Buscar en mapa
            </a>
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Latitud (opcional)">
            <input
              name="latitude"
              inputMode="decimal"
              defaultValue={initial.latitude}
              className={inputClass}
              placeholder="-35.123456"
            />
          </Field>
          <Field label="Longitud (opcional)">
            <input
              name="longitude"
              inputMode="decimal"
              defaultValue={initial.longitude}
              className={inputClass}
              placeholder="-58.123456"
            />
          </Field>
        </div>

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
        />
      </aside>
    </form>
  );
}
