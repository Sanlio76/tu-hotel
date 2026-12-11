"use client";

import { useState } from "react";

import { AgendaFileUpload } from "./agenda-file-upload";
import { KioskSlide, type KioskSlideData } from "./kiosk-slide";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import {
  AGENDA_KIOSK_DESCRIPTION_POSITIONS,
  AGENDA_KIOSK_LAYOUTS,
} from "@/lib/agenda/display";

export type KioskSettingsInitial = {
  layout: string;
  descriptionPos: string;
  bgPath: string | null;
  bgUrl: string | null;
  logoPath: string | null;
  logoUrl: string | null;
  videoUrl: string | null;
  accentColor: string | null;
};

/**
 * Diseño de pantalla del evento (kiosco): layout, fondo, logo, video, color
 * y posición de la descripción, con vista previa en vivo del slide. Lo usan
 * el portal del editor y el detalle del admin global (cada uno con su
 * server action, que llama a la misma RPC auditada).
 */
export function KioskSettingsForm({
  initial,
  preview,
  formAction,
  eventId,
}: {
  initial: KioskSettingsInitial;
  preview: Omit<KioskSlideData, "layout" | "descriptionPos" | "accentColor" | "videoUrl" | "bgUrl" | "logoUrl">;
  formAction: (formData: FormData) => Promise<void>;
  eventId: string;
}) {
  const [layout, setLayout] = useState(initial.layout);
  const [descriptionPos, setDescriptionPos] = useState(initial.descriptionPos);
  const [accentColor, setAccentColor] = useState(initial.accentColor ?? "");
  const [videoUrl, setVideoUrl] = useState(initial.videoUrl ?? "");
  const [bgUrl, setBgUrl] = useState(initial.bgUrl ?? "");
  const [logoUrl, setLogoUrl] = useState(initial.logoUrl ?? "");

  return (
    <form action={formAction} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <input type="hidden" name="eventId" value={eventId} />
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Diseño de pantalla">
            <select
              name="layout"
              value={layout}
              onChange={(e) => setLayout(e.target.value)}
              className={inputClass}
            >
              {AGENDA_KIOSK_LAYOUTS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Descripción en pantalla">
            <select
              name="descriptionPos"
              value={descriptionPos}
              onChange={(e) => setDescriptionPos(e.target.value)}
              className={inputClass}
            >
              {AGENDA_KIOSK_DESCRIPTION_POSITIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field
          label="Video (opcional)"
          help="Link directo a un .mp4/.webm o de YouTube. Reemplaza la foto en la pantalla; suena en silencio y se repite. En un evento privado publicado, cambiar el video lo vuelve a revisión."
        >
          <input
            name="videoUrl"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            className={inputClass}
            placeholder="https://…/video.mp4 o youtube.com/…"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <AgendaFileUpload
            fieldName="bgPath"
            label="Fondo propio (opcional)"
            defaultPath={initial.bgPath}
            defaultUrl={initial.bgUrl}
            onChange={(_path, url) => setBgUrl(url)}
          />
          <AgendaFileUpload
            fieldName="logoPath"
            label="Logo del evento (opcional)"
            defaultPath={initial.logoPath}
            defaultUrl={initial.logoUrl}
            onChange={(_path, url) => setLogoUrl(url)}
          />
        </div>
        <p className="text-xs text-stone-500">
          Sin fondo propio, el fondo completo usa la primera foto del evento.
        </p>

        <Field label="Color de acento (opcional)" help="Tiñe las etiquetas de precio/gratis en la pantalla.">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={accentColor || "#0284c7"}
              onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
              className="h-9 w-12 cursor-pointer rounded border border-stone-300 bg-white"
              aria-label="Elegir color de acento"
            />
            <input
              name="accentColor"
              value={accentColor}
              onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
              className={`${inputClass} max-w-36`}
              placeholder="#0284C7"
            />
            {accentColor && (
              <button
                type="button"
                onClick={() => setAccentColor("")}
                className="text-xs text-red-700 underline"
              >
                Quitar
              </button>
            )}
          </div>
        </Field>

        <Button type="submit">Guardar diseño</Button>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
        <h3 className="text-sm font-semibold text-stone-900">Vista previa de la pantalla</h3>
        <div className="aspect-video w-full overflow-hidden rounded-2xl border border-stone-300 shadow-sm">
          <KioskSlide
            event={{
              ...preview,
              layout,
              descriptionPos,
              accentColor: accentColor || null,
              videoUrl: videoUrl || null,
              bgUrl: bgUrl || null,
              logoUrl: logoUrl || null,
            }}
          />
        </div>
        <p className="text-xs text-stone-500">
          Así se ve el evento en el kiosco (16:9). El video se reproduce en
          silencio y en bucle.
        </p>
      </aside>
    </form>
  );
}
