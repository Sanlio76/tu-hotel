"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import {
  GUEST_EDITOR_SCREEN_MAP,
  GUEST_FIXED_PART_NOTES,
  GUEST_MOVABLE_PARTS,
  GUEST_PART_TEXT_TARGETS,
  guestPartRows,
  guestScreensOf,
  moveGuestPart,
  resetGuestScreen,
  withGuestOptions,
  withGuestScreenParts,
  type GuestEditorScreen,
  type GuestPartConfig,
  type GuestScreenId,
  type GuestScreensOptions,
} from "@/lib/guest-screens";
import { SiteIcon } from "./site-icons";
import type { WebsiteContent } from "@/lib/website-model";
import { homeCoverPhoto } from "@/lib/website-model";

/**
 * Panel derecho del editor con una pantalla del huésped abierta (Etapa 2):
 * si hay una parte elegida, sus opciones (mover si aplica, mostrar/ocultar,
 * textos ES/EN, foto de portada y zona); si no, las generales (letra, bordes
 * y volver al original). Reemplaza a las propiedades del lienzo en este modo.
 */

const PART_LABELS: Record<string, string> = {
  hero: "Portada",
  buscador: "Buscador de fechas",
  categorias: "Habitaciones",
  resumen: "Resumen",
  formulario: "Formulario de datos",
  opciones: "Opciones de pago",
  acciones: "Botones de envío y pago",
  resultado: "Resultado",
  bloques: "Bloques del portal",
  compartir: "Compartir estadía",
  llegada: "Cómo llegar",
  wifi: "Wi-Fi",
  cuenta: "Consumos y cuenta",
  whatsapp: "WhatsApp",
};

const inputClass =
  "mt-1 block min-h-11 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-brand-800";

export function GuestScreensOptions({
  hotelId,
  content,
  editorScreen,
  selectedPartKey,
  onChangeContent,
  onUpload,
  onSelectPart,
}: {
  hotelId: string;
  content: WebsiteContent;
  editorScreen: GuestEditorScreen;
  selectedPartKey: string | null;
  onChangeContent: (next: WebsiteContent, historyKey?: string | null) => void;
  onUpload: (file: File) => Promise<string | null>;
  onSelectPart: (partKey: string | null) => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [uploading, setUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const gs = guestScreensOf(content);
  const screens = gs?.screens;

  const parsed = selectedPartKey
    ? (() => {
        const sep = selectedPartKey.indexOf(":");
        return sep > 0
          ? {
              screen: selectedPartKey.slice(0, sep) as GuestScreenId,
              partId: selectedPartKey.slice(sep + 1),
            }
          : null;
      })()
    : null;
  const rows = parsed ? guestPartRows(screens, parsed.screen) : [];
  const row = parsed ? (rows.find((r) => r.def.id === parsed.partId) ?? null) : null;
  const targets = parsed ? GUEST_PART_TEXT_TARGETS[parsed.screen]?.[parsed.partId] : undefined;
  const fixedNote = parsed ? GUEST_FIXED_PART_NOTES[parsed.screen]?.[parsed.partId] : undefined;
  const isMovable = Boolean(
    parsed && GUEST_MOVABLE_PARTS[parsed.screen].includes(parsed.partId),
  );

  function commitParts(parts: GuestPartConfig[], historyKey?: string | null) {
    if (!parsed) return;
    onChangeContent(withGuestScreenParts(content, parsed.screen, parts), historyKey);
  }

  function updatePart(patch: Partial<GuestPartConfig>, historyKey?: string | null) {
    if (!parsed || !row) return;
    commitParts(
      rows.map((r) =>
        r.def.id === parsed.partId ? { ...r.config, ...patch, id: parsed.partId } : r.config,
      ),
      historyKey,
    );
  }

  // Tipear seguido en un mismo campo cuenta como un solo paso de deshacer
  // (misma ventana que el resto del editor); el resto son pasos sueltos.
  const typingKey = (field: string) =>
    parsed ? `guest:${parsed.screen}:${parsed.partId}:${field}` : null;

  function move(delta: number) {
    if (!parsed || !row) return;
    const idx = rows.findIndex((r) => r.def.id === parsed.partId);
    const next = moveGuestPart(
      parsed.screen,
      rows.map((r) => r.config),
      idx,
      idx + delta,
    );
    if (next) commitParts(next);
  }

  async function onPhotoFile(file: File | null) {
    if (!file) return;
    setUploading(true);
    const url = await onUpload(file);
    setUploading(false);
    if (url) updatePart({ photoUrl: url });
  }

  function resetAll() {
    let next: WebsiteContent = content;
    for (const sub of GUEST_EDITOR_SCREEN_MAP[editorScreen]) {
      next = resetGuestScreen(next, sub);
    }
    onChangeContent(next);
    setConfirmReset(false);
    onSelectPart(null);
  }

  return (
    <div className="space-y-4 p-3">
      <h3 className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
        {row && parsed
          ? `${PART_LABELS[parsed.partId] ?? parsed.partId}`
          : "Opciones de la pantalla"}
      </h3>

      {row && parsed ? (
        <div className="space-y-3">
          {row.def.required ? (
            <p className="rounded-lg bg-stone-50 px-2.5 py-2 text-xs text-stone-600">
              {isMovable
                ? "Se puede mover y personalizar, pero no borrar"
                : "Se puede personalizar, pero no borrar"}
            </p>
          ) : (
            <button
              type="button"
              aria-pressed={row.config.visible !== false}
              onClick={() => updatePart({ visible: row.config.visible === false })}
              className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 outline-none hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              {row.config.visible === false ? "Mostrar en la pantalla" : "Ocultar en la pantalla"}
            </button>
          )}

          {fixedNote && <p className="text-xs text-stone-500">{fixedNote}</p>}

          {isMovable && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => move(-1)}
                disabled={rows.findIndex((r) => r.def.id === parsed.partId) === 0}
                className="min-h-11 flex-1 rounded-lg border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-700 outline-none hover:bg-stone-100 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                <SiteIcon name="arrowLeft" className="mr-1 inline h-4 w-4 align-[-3px]" />
                Subir
              </button>
              <button
                type="button"
                onClick={() => move(1)}
                disabled={
                  rows.findIndex((r) => r.def.id === parsed.partId) === rows.length - 1
                }
                className="min-h-11 flex-1 rounded-lg border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-700 outline-none hover:bg-stone-100 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                Bajar{" "}
                <SiteIcon name="arrowRight" className="inline h-4 w-4 align-[-3px]" />
              </button>
            </div>
          )}

          {editorScreen === "mi-estadia" && parsed.partId === "bloques" && (
            <p className="text-xs text-stone-600">
              Estos bloques se editan en el{" "}
              <Link href={`/dashboard/${hotelId}/portal`} className="font-semibold text-brand-800 underline">
                Portal del huésped
              </Link>
              .
            </p>
          )}

          {targets?.title && (
            <>
              <label className="block text-xs font-medium text-stone-700">
                Título (español)
                <input
                  value={row.config.title ?? ""}
                  maxLength={200}
                  onChange={(e) =>
                    updatePart({ title: e.target.value || undefined }, typingKey("title"))
                  }
                  placeholder="El de siempre"
                  className={inputClass}
                />
              </label>
              <label className="block text-xs font-medium text-stone-700">
                Título (inglés)
                <input
                  value={row.config.titleEn ?? ""}
                  maxLength={200}
                  onChange={(e) =>
                    updatePart({ titleEn: e.target.value || undefined }, typingKey("titleEn"))
                  }
                  placeholder="El de siempre"
                  className={inputClass}
                />
              </label>
            </>
          )}

          {targets?.button && (
            <>
              <label className="block text-xs font-medium text-stone-700">
                Texto del botón (español)
                <input
                  value={row.config.buttonLabel ?? ""}
                  maxLength={80}
                  onChange={(e) =>
                    updatePart(
                      { buttonLabel: e.target.value || undefined },
                      typingKey("buttonLabel"),
                    )
                  }
                  placeholder="El de siempre"
                  className={inputClass}
                />
              </label>
              <label className="block text-xs font-medium text-stone-700">
                Texto del botón (inglés)
                <input
                  value={row.config.buttonLabelEn ?? ""}
                  maxLength={80}
                  onChange={(e) =>
                    updatePart(
                      { buttonLabelEn: e.target.value || undefined },
                      typingKey("buttonLabelEn"),
                    )
                  }
                  placeholder="El de siempre"
                  className={inputClass}
                />
              </label>
            </>
          )}

          {targets?.photo && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-stone-700">Foto de portada</p>
              {(row.config.photoUrl || homeCoverPhoto(content)) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={row.config.photoUrl ?? homeCoverPhoto(content) ?? ""}
                  alt=""
                  className="h-20 w-full rounded-lg object-cover"
                  style={{
                    objectPosition:
                      row.config.photoPosition === "top"
                        ? "center top"
                        : row.config.photoPosition === "bottom"
                          ? "center bottom"
                          : "center",
                  }}
                />
              )}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => updatePart({ photoUrl: null })}
                  className={`min-h-11 rounded-lg px-2.5 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                    !row.config.photoUrl
                      ? "bg-[var(--sit-accent,#134E48)] text-white"
                      : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  Usar la del sitio
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => photoInputRef.current?.click()}
                  className="min-h-11 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700 outline-none hover:bg-stone-100 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                >
                  {uploading ? "Subiendo…" : "Elegir otra / subir una"}
                </button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  aria-hidden="true"
                  tabIndex={-1}
                  onChange={(e) => {
                    void onPhotoFile(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
              </div>
              <label className="block text-xs font-medium text-stone-700">
                Qué zona se ve
                <select
                  aria-label="Zona visible de la foto"
                  value={row.config.photoPosition ?? "center"}
                  onChange={(e) =>
                    updatePart({
                      photoPosition: e.target.value as GuestPartConfig["photoPosition"],
                    })
                  }
                  className={inputClass}
                >
                  <option value="top">Arriba</option>
                  <option value="center">Centro</option>
                  <option value="bottom">Abajo</option>
                </select>
              </label>
            </div>
          )}

          <button
            type="button"
            onClick={() => onSelectPart(null)}
            className="min-h-11 w-full rounded-lg px-3 text-xs font-semibold text-stone-500 underline underline-offset-2 outline-none hover:text-stone-800 focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            Ver las opciones generales
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-stone-500">
            Tocá una parte en la lista o en la vista previa para ver sus opciones; estas son las de toda la pantalla.
          </p>
          <label className="block text-xs font-medium text-stone-700">
            Letra
            <select
              aria-label="Letra de las pantallas"
              value={gs?.options?.font ?? ""}
              onChange={(e) =>
                onChangeContent(
                  withGuestOptions(content, {
                    font: (e.target.value || undefined) as GuestScreensOptions["font"],
                  }),
                )
              }
              className={inputClass}
            >
              <option value="">La de la plantilla</option>
              <option value="sans">Sin serifa</option>
              <option value="serif">Con serifa</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-stone-700">
            Bordes
            <select
              aria-label="Bordes de las pantallas"
              value={gs?.options?.borders ?? ""}
              onChange={(e) =>
                onChangeContent(
                  withGuestOptions(content, {
                    borders: (e.target.value || undefined) as GuestScreensOptions["borders"],
                  }),
                )
              }
              className={inputClass}
            >
              <option value="">Los del estilo</option>
              <option value="rectos">Rectos</option>
              <option value="redondeados">Redondeados</option>
            </select>
          </label>

          <div className="border-t border-stone-200 pt-3">
            {confirmReset ? (
              <div className="space-y-1.5">
                <p className="text-xs text-stone-600">
                  ¿Volver al original? Se pierden los cambios de esta pantalla.
                </p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={resetAll}
                    className="min-h-11 flex-1 rounded-lg bg-red-700 px-2 text-xs font-semibold text-white outline-none hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  >
                    Sí, volver al original
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-11 flex-1 rounded-lg border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-700 outline-none hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 outline-none hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                Volver al original
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
