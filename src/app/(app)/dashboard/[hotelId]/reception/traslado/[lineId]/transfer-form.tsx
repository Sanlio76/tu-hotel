"use client";

import { useState } from "react";

import { ActionBar } from "@/components/ui/action-bar";
import { RoomNumber } from "@/components/ui/room-number";

import { transferGuests } from "./actions";

export type TransferRoomOption = {
  id: string;
  code: string;
  category: string;
};

const cardClass =
  "rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] p-4 shadow-sm";
const sectionTitleClass =
  "text-xs font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase";
const inputClass =
  "mt-1 block min-h-[var(--rec-control-h,44px)] w-full rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--rec-ink,#1C2624)] outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";
const primaryBtnClass =
  "items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] text-base font-bold whitespace-nowrap text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2 disabled:opacity-50";

/**
 * Formulario de traslado (etapa 4): la misma acción `transferGuests` y los
 * mismos campos de siempre; la elección de habitación libre es por tiles
 * con buscador local (la lista ya viene calculada del servidor) y el botón
 * principal lleva el número elegido («Pasar a la 105»).
 */
export function TransferForm({
  hotelId,
  lineId,
  ticketId,
  rooms,
  fromDefault,
  maxFrom,
  initialReason,
  originCode,
  guestName,
  stayMeta,
  bookingCode,
}: {
  hotelId: string;
  lineId: string;
  ticketId?: string;
  rooms: TransferRoomOption[];
  fromDefault: string;
  maxFrom: string;
  initialReason: string;
  originCode: string;
  guestName: string;
  stayMeta: string;
  bookingCode: string;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<TransferRoomOption | null>(null);
  const noRooms = rooms.length === 0;
  const filtered =
    query.trim() === ""
      ? rooms
      : rooms.filter((room) =>
          `${room.code} ${room.category}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        );
  const submitLabel = selected ? `Pasar a la ${selected.code}` : "Pasar a la nueva habitación";

  return (
    <form action={transferGuests}>
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="lineId" value={lineId} />
      {ticketId ? <input type="hidden" name="ticketId" value={ticketId} /> : null}
      <input type="hidden" name="newRoomId" value={selected?.id ?? ""} />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section aria-label="Estadía actual" className={cardClass}>
            <h2 className={sectionTitleClass}>Estadía actual</h2>
            <div className="mt-3 flex items-center gap-3">
              <RoomNumber label={originCode} />
              <div className="min-w-0">
                <p className="rec-display text-xl font-extrabold text-[var(--rec-ink,#1C2624)]">
                  {guestName}
                </p>
                <p className="text-[13px] text-[var(--rec-muted,#5C6663)]">
                  Habitación {originCode} · {stayMeta} · {bookingCode}
                </p>
              </div>
            </div>
          </section>

          <section aria-label="Habitación nueva" className={cardClass}>
            <h2 className={sectionTitleClass}>Habitación nueva (libres)</h2>
            {noRooms ? (
              <p className="mt-3 text-sm font-medium text-red-800">
                No hay habitaciones libres hasta la salida de este tramo.
              </p>
            ) : (
              <>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar por número o tipo"
                  aria-label="Buscar habitación"
                  className={`${inputClass} mt-3`}
                />
                {filtered.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--rec-muted,#5C6663)]">
                    Sin habitaciones para esa búsqueda.
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {filtered.map((room) => {
                      const isSelected = selected?.id === room.id;
                      return (
                        <button
                          key={room.id}
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`Habitación ${room.code}${room.category ? `, ${room.category}` : ""}`}
                          onClick={() => setSelected(room)}
                          className={`min-h-[72px] rounded-[var(--rec-radius-card,18px)] border bg-white px-2 py-3 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                            isSelected
                              ? "border-2 border-[var(--rec-accent,#134E48)] bg-[var(--rec-accent-soft,#E7EFED)]"
                              : "border-[var(--rec-line,#E4E4DF)] hover:border-[var(--rec-accent,#134E48)]"
                          }`}
                        >
                          <span className="rec-display block text-xl font-extrabold text-[var(--rec-accent,#134E48)]">
                            {room.code}
                          </span>
                          {room.category ? (
                            <span className="mt-0.5 block truncate text-xs text-[var(--rec-muted,#5C6663)]">
                              {room.category}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section aria-label="Cuándo y por qué" className={cardClass}>
            <h2 className={sectionTitleClass}>Cuándo y por qué</h2>
            <div className="mt-3 space-y-3">
              <label className="block text-sm font-medium text-stone-700">
                Duerme en la nueva desde la noche del
                <input
                  type="date"
                  name="fromDate"
                  required
                  defaultValue={fromDefault}
                  min={fromDefault}
                  max={maxFrom}
                  className={inputClass}
                />
                <span className="mt-1 block text-xs font-normal text-stone-500">
                  Libres calculadas desde {fromDefault}. Si elegís otra fecha, la base vuelve a
                  controlar la disponibilidad.
                </span>
              </label>
              <label className="block text-sm font-medium text-stone-700">
                Motivo
                <textarea
                  name="reason"
                  required
                  minLength={3}
                  maxLength={300}
                  rows={2}
                  placeholder="Ej. no anda el aire acondicionado"
                  defaultValue={initialReason}
                  className={inputClass}
                />
              </label>
              <p className="text-sm text-[var(--rec-muted,#5C6663)]">
                Se conservan la reserva, los consumos, el código y los huéspedes. El total no
                cambia.
              </p>
            </div>
          </section>

          <button
            type="submit"
            disabled={noRooms}
            className={`${primaryBtnClass} hidden h-14 w-full sm:inline-flex`}
          >
            {submitLabel}
          </button>
        </div>
      </div>

      <ActionBar className="sm:hidden">
        <button
          type="submit"
          disabled={noRooms}
          className={`${primaryBtnClass} flex min-h-[var(--rec-primary-h,56px)] w-full`}
        >
          {submitLabel}
        </button>
      </ActionBar>
    </form>
  );
}
