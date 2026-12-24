"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import {
  GUEST_PART_TEXT_TARGETS,
  guestScreensOf,
  moveGuestPart,
  resetGuestScreen,
  resolveGuestParts,
  withGuestOptions,
  withGuestScreenParts,
  type GuestPartConfig,
  type GuestScreenId,
  type GuestScreensOptions,
} from "@/lib/guest-screens";
import type { WebsiteContent } from "@/lib/website-model";
import { homeCoverPhoto } from "@/lib/website-model";

/**
 * Edición básica de las pantallas del huésped (Etapa 2) desde el editor del
 * sitio: selector de pantallas (solo con estilo elegido), «Lo que viene en la
 * pantalla» (mover, mostrar/ocultar) y opciones de la parte elegida (textos
 * ES/EN, foto de portada y zona, letra y bordes). Todo cambio pasa por
 * `onChangeContent` (el mismo borrador, deshacer y guardado del editor); los
 * bloques de Mi estadía se siguen editando en el Portal del huésped.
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

export function GuestScreensRail({
  hotelId,
  content,
  activeScreen,
  selectedPart,
  onSelectScreen,
  onSelectPart,
  onChangeContent,
  onUpload,
  onChooseStyle,
}: {
  hotelId: string;
  content: WebsiteContent;
  activeScreen: GuestScreenId | null;
  selectedPart: string | null;
  onSelectScreen: (screen: GuestScreenId | null) => void;
  onSelectPart: (partId: string | null) => void;
  onChangeContent: (next: WebsiteContent) => void;
  onUpload: (file: File) => Promise<string | null>;
  onChooseStyle: () => void;
}) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [uploading, setUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const gs = guestScreensOf(content);
  const style = gs?.style;
  const reservarGroup = ["elegir", "datos", "pago"].includes(activeScreen ?? "");
  const screen: GuestScreenId | null = activeScreen;

  const storedParts: GuestPartConfig[] = screen
    ? (gs?.screens?.[screen]?.parts ?? [])
    : [];
  const rows = screen
    ? resolveGuestParts(screen, gs?.screens?.[screen]).map((def) => ({
        def,
        config: {
          id: def.id,
          visible: def.visible,
          ...(storedParts.find((p) => p.id === def.id) ?? {}),
        } as GuestPartConfig,
      }))
    : [];
  const selectedRow = selectedPart
    ? (rows.find((r) => r.def.id === selectedPart) ?? null)
    : null;
  const targets = screen && selectedPart ? GUEST_PART_TEXT_TARGETS[screen]?.[selectedPart] : undefined;

  function commitParts(parts: GuestPartConfig[]) {
    if (!screen) return;
    onChangeContent(withGuestScreenParts(content, screen, parts));
  }

  function updatePart(partId: string, patch: Partial<GuestPartConfig>) {
    commitParts(
      rows.map((r) =>
        r.def.id === partId ? { ...r.config, ...patch, id: partId } : r.config,
      ),
    );
  }

  function move(from: number, to: number) {
    if (!screen) return;
    const next = moveGuestPart(screen, rows.map((r) => r.config), from, to);
    if (next) commitParts(next);
  }

  function canMove(from: number, to: number): boolean {
    if (!screen) return false;
    return moveGuestPart(screen, rows.map((r) => r.config), from, to) !== null;
  }

  async function onPhotoFile(file: File | null) {
    if (!file || !selectedPart) return;
    setUploading(true);
    const url = await onUpload(file);
    setUploading(false);
    if (url) updatePart(selectedPart, { photoUrl: url });
  }

  const selectScreen = (next: GuestScreenId | null) => {
    setConfirmReset(false);
    onSelectScreen(next);
    onSelectPart(null);
  };

  return (
    <section className="space-y-3 border-b border-[var(--sit-line,#E4E4DF)] p-3" aria-label="Pantallas del huésped">
      <h3 className="text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
        Pantallas del huésped
      </h3>

      {!style ? (
        <div className="space-y-2">
          <p className="text-xs text-stone-600">
            Todavía no hay un estilo elegido: sin estilo, Reservar y Mi estadía se ven como hoy.
          </p>
          <button
            type="button"
            onClick={onChooseStyle}
            className="w-full rounded-lg border border-dashed border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
          >
            Elegir estilo de pantalla
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1" role="tablist" aria-label="Pantallas del huésped">
            {(
              [
                ["Reservar", reservarGroup, "elegir"],
                ["Confirmación", activeScreen === "confirmacion", "confirmacion"],
                ["Mi estadía", activeScreen === "mi-estadia", "mi-estadia"],
              ] as const
            ).map(([label, active, target]) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectScreen(target)}
                className={`min-h-11 rounded-lg px-1 text-[11px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                  active
                    ? "bg-[var(--sit-accent,#134E48)] text-white"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {reservarGroup && (
            <div className="flex gap-1" aria-label="Pasos de Reservar">
              {(
                [
                  ["Elegir", "elegir"],
                  ["Datos", "datos"],
                  ["Pago", "pago"],
                ] as const
              ).map(([label, id]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={activeScreen === id}
                  onClick={() => selectScreen(id)}
                  className={`min-h-11 flex-1 rounded-lg px-1 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                    activeScreen === id
                      ? "bg-[var(--sit-accent-soft,#E7EFED)] font-bold text-[var(--sit-accent,#134E48)]"
                      : "border border-stone-300 bg-white text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {screen && (
            <>
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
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
                    className="mt-1 block min-h-11 w-full rounded-lg border border-stone-300 px-2 text-sm outline-none focus:border-brand-800"
                  >
                    <option value="">La de la plantilla</option>
                    <option value="sans">Sin serifa</option>
                    <option value="serif">Con serifa</option>
                  </select>
                </label>
                <label className="block text-[11px] font-semibold tracking-wide text-stone-500 uppercase">
                  Bordes
                  <select
                    aria-label="Bordes de las pantallas"
                    value={gs?.options?.borders ?? "redondeados"}
                    onChange={(e) =>
                      onChangeContent(
                        withGuestOptions(content, {
                          borders: e.target.value as GuestScreensOptions["borders"],
                        }),
                      )
                    }
                    className="mt-1 block min-h-11 w-full rounded-lg border border-stone-300 px-2 text-sm outline-none focus:border-brand-800"
                  >
                    <option value="redondeados">Redondeados</option>
                    <option value="rectos">Rectos</option>
                  </select>
                </label>
              </div>

              <div>
                <p className="text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                  Lo que viene en la pantalla
                </p>
                <ul className="mt-1.5 space-y-1">
                  {rows.map((row, idx) => {
                    const isSelected = selectedPart === row.def.id;
                    return (
                      <li
                        key={row.def.id}
                        draggable
                        onDragStart={() => setDragIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragIdx !== null) move(dragIdx, idx);
                          setDragIdx(null);
                        }}
                        onClick={() => onSelectPart(row.def.id)}
                        className={`flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                          isSelected
                            ? "border-[var(--sit-accent,#134E48)] bg-[var(--sit-accent-soft,#E7EFED)] font-semibold text-stone-800"
                            : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                        } ${!row.def.visible ? "opacity-60" : ""}`}
                      >
                        <span aria-hidden="true" title="Arrastrar" className="cursor-grab px-0.5 text-stone-400">
                          ⠿
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {PART_LABELS[row.def.id] ?? row.def.id}
                          {row.def.required ? "" : row.config.visible === false ? " (oculta)" : ""}
                        </span>
                        <button
                          type="button"
                          aria-label={`Subir ${PART_LABELS[row.def.id] ?? row.def.id}`}
                          disabled={!canMove(idx, idx - 1)}
                          onClick={(e) => {
                            e.stopPropagation();
                            move(idx, idx - 1);
                          }}
                          className="grid h-11 w-8 place-items-center rounded text-stone-600 outline-none hover:bg-stone-100 disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={`Bajar ${PART_LABELS[row.def.id] ?? row.def.id}`}
                          disabled={!canMove(idx, idx + 1)}
                          onClick={(e) => {
                            e.stopPropagation();
                            move(idx, idx + 1);
                          }}
                          className="grid h-11 w-8 place-items-center rounded text-stone-600 outline-none hover:bg-stone-100 disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                        >
                          ↓
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {selectedRow && (
                <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-3">
                  <p className="text-xs font-bold text-stone-800">
                    {PART_LABELS[selectedRow.def.id] ?? selectedRow.def.id}
                  </p>

                  {selectedRow.def.required ? (
                    <p className="rounded-lg bg-stone-50 px-2.5 py-2 text-[11px] text-stone-600">
                      Viene con la pantalla: se puede mover y personalizar, pero no borrar
                    </p>
                  ) : (
                    <button
                      type="button"
                      aria-pressed={selectedRow.config.visible !== false}
                      onClick={() =>
                        updatePart(selectedRow.def.id, {
                          visible: selectedRow.config.visible === false,
                        })
                      }
                      className="min-h-11 w-full rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-700 outline-none hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                    >
                      {selectedRow.config.visible === false ? "Mostrar en la pantalla" : "Ocultar en la pantalla"}
                    </button>
                  )}

                  {screen === "mi-estadia" && selectedRow.def.id === "bloques" && (
                    <p className="text-[11px] text-stone-600">
                      Estos bloques se editan en el{" "}
                      <Link
                        href={`/dashboard/${hotelId}/portal`}
                        className="font-semibold text-brand-800 underline"
                      >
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
                          value={selectedRow.config.title ?? ""}
                          maxLength={200}
                          onChange={(e) =>
                            updatePart(selectedRow.def.id, {
                              title: e.target.value || undefined,
                            })
                          }
                          placeholder="El de siempre"
                          className={inputClass}
                        />
                      </label>
                      <label className="block text-xs font-medium text-stone-700">
                        Título (inglés)
                        <input
                          value={selectedRow.config.titleEn ?? ""}
                          maxLength={200}
                          onChange={(e) =>
                            updatePart(selectedRow.def.id, {
                              titleEn: e.target.value || undefined,
                            })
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
                          value={selectedRow.config.buttonLabel ?? ""}
                          maxLength={80}
                          onChange={(e) =>
                            updatePart(selectedRow.def.id, {
                              buttonLabel: e.target.value || undefined,
                            })
                          }
                          placeholder="El de siempre"
                          className={inputClass}
                        />
                      </label>
                      <label className="block text-xs font-medium text-stone-700">
                        Texto del botón (inglés)
                        <input
                          value={selectedRow.config.buttonLabelEn ?? ""}
                          maxLength={80}
                          onChange={(e) =>
                            updatePart(selectedRow.def.id, {
                              buttonLabelEn: e.target.value || undefined,
                            })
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
                      {(selectedRow.config.photoUrl || homeCoverPhoto(content)) && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={selectedRow.config.photoUrl ?? homeCoverPhoto(content) ?? ""}
                          alt=""
                          className="h-20 w-full rounded-lg object-cover"
                          style={{
                            objectPosition:
                              selectedRow.config.photoPosition === "top"
                                ? "center top"
                                : selectedRow.config.photoPosition === "bottom"
                                  ? "center bottom"
                                  : "center",
                          }}
                        />
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => updatePart(selectedRow.def.id, { photoUrl: null })}
                          className={`min-h-11 rounded-lg px-2.5 text-[11px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                            !selectedRow.config.photoUrl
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
                          className="min-h-11 rounded-lg border border-stone-300 bg-white px-2.5 text-[11px] font-semibold text-stone-700 outline-none hover:bg-stone-100 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand-600/40"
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
                          value={selectedRow.config.photoPosition ?? "center"}
                          onChange={(e) =>
                            updatePart(selectedRow.def.id, {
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
                </div>
              )}

              <div className="border-t border-stone-200 pt-2">
                {confirmReset ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-stone-600">
                      ¿Volver al original? Se pierden los cambios de esta pantalla.
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onChangeContent(resetGuestScreen(content, screen));
                          setConfirmReset(false);
                          onSelectPart(null);
                        }}
                        className="min-h-11 flex-1 rounded-lg bg-red-700 px-2 text-[11px] font-semibold text-white outline-none hover:bg-red-800 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                      >
                        Sí, volver al original
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="min-h-11 flex-1 rounded-lg border border-stone-300 bg-white px-2 text-[11px] font-semibold text-stone-700 outline-none hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-brand-600/40"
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
            </>
          )}
        </>
      )}
    </section>
  );
}
