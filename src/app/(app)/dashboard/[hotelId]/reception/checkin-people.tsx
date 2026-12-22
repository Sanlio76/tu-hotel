"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

import { PinCard } from "./pin-card";
import { saveBookingGuests } from "./actions";
import { markAllArrivalsFromClient, setGuestArrivalFromClient } from "./actions";

export type CheckinPerson = {
  id: string;
  position: number;
  full_name: string;
  document_number: string | null;
  arrived_at: string | null;
};

type Row = {
  position: number;
  guestId: string | null;
  name: string;
  doc: string;
};

/**
 * Personas de la pantalla de check-in (etapa 2): una fila por persona con
 * casilla de llegada, nombre y documento. La casilla llama la misma RPC
 * de siempre sin navegar (conserva lo tipeado sin guardar, se deshabilita
 * mientras guarda y revierte con error visible si falla); «Guardar
 * personas» sigue siendo el formulario de la RPC de siempre.
 */
export function CheckinPeople({
  hotelId,
  bookingId,
  bookingCode,
  canOperate,
  expectedCount,
  titularName,
  initialGuests,
  hotelName,
  roomsLine,
}: {
  hotelId: string;
  bookingId: string;
  bookingCode: string;
  canOperate: boolean;
  expectedCount: number;
  titularName: string;
  initialGuests: CheckinPerson[];
  hotelName: string;
  roomsLine: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() =>
    Array.from({ length: expectedCount }, (_, i) => {
      const position = i + 1;
      const saved = initialGuests.find((g) => g.position === position);
      return {
        position,
        guestId: saved?.id ?? null,
        name: saved?.full_name ?? (position === 1 ? titularName : ""),
        doc: saved?.document_number ?? "",
      };
    }),
  );
  const [arrivedOverride, setArrivedOverride] = useState<Record<number, boolean>>({});
  const [pendingPos, setPendingPos] = useState<number | null>(null);
  const [pendingAll, setPendingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issuedPin, setIssuedPin] = useState<string | null>(null);

  const savedByPosition = new Map(initialGuests.map((g) => [g.position, g]));
  const arrivedOf = (row: Row) =>
    arrivedOverride[row.position] ?? Boolean(savedByPosition.get(row.position)?.arrived_at);
  const arrivedCount = rows.filter((r) => arrivedOf(r)).length;
  const savedCount = initialGuests.length;
  const busy = pendingPos !== null || pendingAll;

  async function toggleArrival(row: Row) {
    if (!row.guestId || busy) return;
    const next = !arrivedOf(row);
    setError(null);
    setPendingPos(row.position);
    setArrivedOverride((prev) => ({ ...prev, [row.position]: next }));
    try {
      const result = await setGuestArrivalFromClient({
        hotelId,
        guestId: row.guestId,
        arrived: next,
      });
      if ("error" in result) {
        setArrivedOverride((prev) => {
          const copy = { ...prev };
          delete copy[row.position];
          return copy;
        });
        setError(result.error);
      } else if (result.ok && result.pin) {
        // Sin navegar: la pantalla conserva lo tipeado sin guardar.
        setIssuedPin(result.pin);
      }
    } catch {
      setArrivedOverride((prev) => {
        const copy = { ...prev };
        delete copy[row.position];
        return copy;
      });
      setError("No se pudo marcar la llegada. Intentá de nuevo.");
    } finally {
      setPendingPos(null);
    }
  }

  async function markAll() {
    if (busy) return;
    setError(null);
    setPendingAll(true);
    const optimistic: Record<number, boolean> = {};
    for (const row of rows) if (row.guestId) optimistic[row.position] = true;
    setArrivedOverride((prev) => ({ ...prev, ...optimistic }));
    try {
      const result = await markAllArrivalsFromClient({ hotelId, bookingId });
      if ("error" in result) {
        setArrivedOverride({});
        setError(result.error);
        router.refresh();
      } else if (result.ok && result.pin) {
        setIssuedPin(result.pin);
      }
    } catch {
      setArrivedOverride({});
      setError("No se pudieron marcar las llegadas. Intentá de nuevo.");
      router.refresh();
    } finally {
      setPendingAll(false);
    }
  }

  const inputClass =
    "min-h-[var(--rec-control-h,44px)] rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--rec-ink,#1C2624)] outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

  return (
    <form action={saveBookingGuests}>
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="bookingCode" value={bookingCode} />
      <input type="hidden" name="returnTo" value={`checkin:${bookingId}`} />
      <p className="text-xs font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase">
        {savedCount > 0
          ? `Personas · ${arrivedCount} de ${savedCount} llegaron`
          : `Personas · ${expectedCount} por cargar`}
      </p>
      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}
      {issuedPin ? (
        <div className="mt-3">
          <PinCard pin={issuedPin} hotelName={hotelName} roomsLine={roomsLine} />
        </div>
      ) : null}
      <div className="mt-3 space-y-2">
        {rows.map((row) => {
          const arrived = arrivedOf(row);
          const displayName = row.name.trim() || `Persona ${row.position}`;
          return (
            <div key={row.position} className="flex items-center gap-2">
              {canOperate && row.guestId ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleArrival(row)}
                  aria-pressed={arrived}
                  aria-label={
                    arrived
                      ? `Desmarcar llegada de ${displayName}`
                      : `Marcar llegada de ${displayName}`
                  }
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 disabled:opacity-50 ${
                    arrived
                      ? "border-transparent bg-[var(--rec-accent,#134E48)] text-white"
                      : "border-[var(--rec-line,#E4E4DF)] bg-white text-transparent"
                  }`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m4 12.5 5 5L20 6.5" />
                  </svg>
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${
                    arrived
                      ? "border-transparent bg-[var(--rec-accent,#134E48)] text-white"
                      : "border-[var(--rec-line,#E4E4DF)] bg-white text-transparent"
                  }`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m4 12.5 5 5L20 6.5" />
                  </svg>
                </span>
              )}
              {canOperate ? (
                <>
                  <input
                    name={`guestName${row.position}`}
                    value={row.name}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.position === row.position ? { ...r, name: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder={row.position === 1 ? "Titular" : `Persona ${row.position}`}
                    aria-label={`Nombre persona ${row.position}`}
                    className={`${inputClass} min-w-0 flex-1`}
                  />
                  <input
                    name={`guestDoc${row.position}`}
                    value={row.doc}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.position === row.position ? { ...r, doc: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Documento"
                    aria-label={`Documento persona ${row.position}`}
                    className={`${inputClass} w-28 min-w-0 shrink-0 sm:w-40`}
                  />
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate font-medium text-stone-800">
                    {displayName}
                  </span>
                  {row.doc ? (
                    <span className="shrink-0 text-sm text-stone-500">{row.doc}</span>
                  ) : null}
                </>
              )}
            </div>
          );
        })}
      </div>
      {canOperate ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="accentOutline"
            size="touch"
            disabled={busy || arrivedCount >= savedCount}
            onClick={() => void markAll()}
          >
            Llegaron todos
          </Button>
          <Button type="submit" variant="accentOutline" size="touch" disabled={busy}>
            Guardar personas
          </Button>
        </div>
      ) : null}
    </form>
  );
}
