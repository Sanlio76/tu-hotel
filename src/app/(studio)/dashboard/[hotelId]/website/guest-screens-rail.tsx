"use client";

import { useRef, useState } from "react";

import {
  GUEST_EDITOR_SCREEN_MAP,
  GUEST_FIXED_PART_NOTES,
  GUEST_MOVABLE_PARTS,
  guestPartRows,
  guestScreensOf,
  moveGuestPart,
  withGuestScreenParts,
  type GuestEditorScreen,
  type GuestScreenId,
} from "@/lib/guest-screens";
import type { WebsiteContent } from "@/lib/website-model";

import { SiteIcon } from "./site-icons";

/**
 * Riel izquierdo de las pantallas del huésped (Etapa 2): selector de pantalla
 * (Reservar en una sola vista, como en la web) y la lista «Lo que viene en la
 * pantalla». La lista se elige también con teclado (Tab + Enter/Espacio,
 * flechas para recorrer). Solo se puede mover lo que de verdad cambia en la web
 * (`GUEST_MOVABLE_PARTS`): la portada va siempre arriba y el resumen siempre
 * al costado, sin flechas ni arrastre. Las opciones de la parte elegida y las
 * generales viven en el panel derecho.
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

const SUB_SCREEN_LABELS: Partial<Record<GuestScreenId, string>> = {
  elegir: "Elegir",
  datos: "Datos",
  pago: "Pago",
};

export function GuestScreensRail({
  content,
  activeScreen,
  selectedPart,
  onSelectScreen,
  onSelectPart,
  onChangeContent,
  onChooseStyle,
}: {
  content: WebsiteContent;
  activeScreen: GuestEditorScreen | null;
  selectedPart: string | null;
  onSelectScreen: (screen: GuestEditorScreen | null) => void;
  onSelectPart: (partKey: string | null) => void;
  onChangeContent: (next: WebsiteContent) => void;
  onChooseStyle: () => void;
}) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement | null>());

  const gs = guestScreensOf(content);
  const screens = gs?.screens;
  const hasStyle = Boolean(gs?.style);

  const selectScreen = (next: GuestEditorScreen | null) => {
    onSelectScreen(next);
    onSelectPart(null);
  };

  const commitMove = (subScreen: GuestScreenId, from: number, to: number) => {
    const rows = guestPartRows(screens, subScreen);
    const next = moveGuestPart(
      subScreen,
      rows.map((r) => r.config),
      from,
      to,
    );
    if (next) onChangeContent(withGuestScreenParts(content, subScreen, next));
  };

  const canMove = (subScreen: GuestScreenId, from: number, to: number) => {
    const rows = guestPartRows(screens, subScreen);
    return moveGuestPart(
      subScreen,
      rows.map((r) => r.config),
      from,
      to,
    ) !== null;
  };

  const flatKeys: string[] = [];
  if (activeScreen) {
    for (const sub of GUEST_EDITOR_SCREEN_MAP[activeScreen]) {
      for (const row of guestPartRows(screens, sub)) flatKeys.push(`${sub}:${row.def.id}`);
    }
  }

  const focusKey = (key: string) => {
    rowRefs.current.get(key)?.focus();
  };

  return (
    <section className="space-y-3 border-b border-[var(--sit-line,#E4E4DF)] p-3" aria-label="Pantallas del huésped">
      <h3 className="text-xs font-semibold tracking-wider text-stone-400 uppercase">
        Pantallas del huésped
      </h3>

      {!hasStyle ? (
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
                ["Reservar", "reservar"],
                ["Confirmación", "confirmacion"],
                ["Mi estadía", "mi-estadia"],
              ] as const
            ).map(([label, id]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeScreen === id}
                onClick={() => selectScreen(activeScreen === id ? null : id)}
                className={`min-h-11 rounded-lg px-1 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                  activeScreen === id
                    ? "bg-[var(--sit-accent,#134E48)] text-white"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeScreen && (
            <>
              <p className="text-xs font-semibold tracking-wider text-stone-400 uppercase">
                Lo que viene en la pantalla
              </p>
              {GUEST_EDITOR_SCREEN_MAP[activeScreen].map((sub) => {
                const rows = guestPartRows(screens, sub);
                const movable = GUEST_MOVABLE_PARTS[sub];
                return (
                  <div key={sub} className="space-y-1">
                    {GUEST_EDITOR_SCREEN_MAP[activeScreen].length > 1 && (
                      <p className="pt-1 text-xs font-bold tracking-wider text-stone-400 uppercase">
                        {SUB_SCREEN_LABELS[sub]}
                      </p>
                    )}
                    <ul className="space-y-1">
                      {rows.map((row, idx) => {
                        const key = `${sub}:${row.def.id}`;
                        const isSelected = selectedPart === key;
                        const isMovable = movable.includes(row.def.id);
                        const fixedNote = GUEST_FIXED_PART_NOTES[sub]?.[row.def.id];
                        return (
                          <li
                            key={key}
                            ref={(el) => {
                              rowRefs.current.set(key, el);
                            }}
                            tabIndex={0}
                            role="button"
                            aria-current={isSelected ? "true" : undefined}
                            aria-label={`${PART_LABELS[row.def.id] ?? row.def.id}${fixedNote ? ` (${fixedNote})` : ""}`}
                            draggable={isMovable}
                            onDragStart={() => setDragKey(key)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (!dragKey) return;
                              const [fromScreen, fromPart] = dragKey.split(":");
                              if (fromScreen !== sub) return;
                              const fromIdx = rows.findIndex((r) => r.def.id === fromPart);
                              if (fromIdx >= 0) commitMove(sub, fromIdx, idx);
                              setDragKey(null);
                            }}
                            onClick={() => onSelectPart(key)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onSelectPart(key);
                              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                                e.preventDefault();
                                const pos = flatKeys.indexOf(key);
                                const nextKey =
                                  flatKeys[e.key === "ArrowDown" ? pos + 1 : pos - 1];
                                if (nextKey) {
                                  onSelectPart(nextKey);
                                  focusKey(nextKey);
                                }
                              }
                            }}
                            className={`flex cursor-pointer items-center gap-1 rounded-lg border px-1.5 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                              isSelected
                                ? "border-[var(--sit-accent,#134E48)] bg-[var(--sit-accent-soft,#E7EFED)] font-semibold text-stone-800"
                                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                            } ${!row.def.visible ? "opacity-60" : ""}`}
                          >
                            {isMovable && (
                              <span aria-hidden="true" title="Arrastrar" className="cursor-grab px-0.5 text-stone-400">
                                ⠿
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">
                                {PART_LABELS[row.def.id] ?? row.def.id}
                                {!row.def.required && row.config.visible === false ? " (oculta)" : ""}
                              </span>
                              {fixedNote && (
                                <span className="block text-xs font-normal text-stone-400">
                                  {fixedNote}
                                </span>
                              )}
                            </span>
                            {isMovable && (
                              <>
                                <button
                                  type="button"
                                  aria-label={`Subir ${PART_LABELS[row.def.id] ?? row.def.id}`}
                                  disabled={!canMove(sub, idx, idx - 1)}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    commitMove(sub, idx, idx - 1);
                                  }}
                                  className="grid h-11 w-8 place-items-center rounded text-stone-600 outline-none hover:bg-stone-100 disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                                >
                                  <SiteIcon name="arrowUp" className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Bajar ${PART_LABELS[row.def.id] ?? row.def.id}`}
                                  disabled={!canMove(sub, idx, idx + 1)}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    commitMove(sub, idx, idx + 1);
                                  }}
                                  className="grid h-11 w-8 place-items-center rounded text-stone-600 outline-none hover:bg-stone-100 disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-brand-600/40"
                                >
                                  <SiteIcon name="arrowDown" className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              <p className="text-xs text-stone-400">
                Tocá una parte en la lista o en la vista previa para ver sus opciones a la derecha.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
