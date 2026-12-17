"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import type { OccupancyTier } from "@/lib/occupancy";
import { stayPrice, type WeekendConfig } from "@/lib/stay-price";

import { checkInBooking, cancelBooking } from "../bookings/actions";
import { Button } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { formatMoney, titleCaseName } from "@/lib/format";

export type DragLine = {
  lineId: string;
  bookingId: string;
  code: string;
  guestName: string | null;
  roomId: string;
  checkIn: string;
  checkOut: string;
  status: string;
  origin: string;
  adults: number;
  /** Se cobró por personas (web siempre; Panel desde el Paquete 23 con una habitación). */
  pricedByGuests: boolean;
  /** Efecto de los menores en el precio (tramos de edad del hotel). */
  childAsAdult: number;
  childFixedCents: number;
  linePriceCents: number;
  totalCents: number;
  depositCents: number | null;
  paymentsCents: number;
  chargesCents: number;
};

export type DragRoom = {
  id: string;
  code: string;
  categoryName: string;
  effectiveBase: number;
  effectiveExtra: number;
  weekendBase: number;
  weekendExtra: number;
  /** Tramos por cantidad de personas (Paquete 23); null = persona extra. */
  occupancy: OccupancyTier[] | null;
  /** Extras de la tarifa efectiva de la habitación (0137): por estadía y por noche. */
  extrasPerStayCents?: number;
  extrasPerNightCents?: number;
};

/**
 * Vista previa del precio de una línea movida: misma regla que la base
 * (room_stay_quote_people); personas según cómo se cobró la reserva.
 */
function previewLinePrice(
  line: DragLine,
  room: DragRoom | undefined,
  checkIn: string,
  checkOut: string,
  weekend: WeekendConfig,
): number {
  if (!room) return line.linePriceCents;
  if (checkIn >= checkOut) return 0;
  return stayPrice(
    {
      weekdayNight: room.effectiveBase,
      weekdayExtra: room.effectiveExtra,
      weekendNight: room.weekendBase,
      weekendExtra: room.weekendExtra,
      occupancy: room.occupancy,
    },
    checkIn,
    checkOut,
    line.pricedByGuests ? line.adults : null,
    weekend,
    line.pricedByGuests ? { asAdult: line.childAsAdult, fixedCents: line.childFixedCents } : undefined,
    { perStayCents: room.extrasPerStayCents ?? 0, perNightCents: room.extrasPerNightCents ?? 0 },
  ).total;
}

export type DragBlock = { roomId: string | null; checkIn: string; checkOut: string };

type DraftMove = {
  line: DragLine;
  roomId: string;
  checkIn: string;
  checkOut: string;
};

type DragContextValue = {
  beginDrag: (
    e: React.PointerEvent,
    line: DragLine,
    zone: "left" | "right" | "move",
  ) => void;
  segmentClick: (e: React.MouseEvent, line: DragLine) => void;
};

const DragContext = createContext<DragContextValue | null>(null);

function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d + days);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${dd}`;
}

function diffDays(a: string, b: string): number {
  const parse = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d).getTime();
  };
  return Math.round((parse(b) - parse(a)) / 86_400_000);
}

function fmtDay(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d} ${months[(m ?? 1) - 1]}`;
}

/**
 * Interacción con las barras de reserva: clic abre el detalle rápido (panel
 * lateral), arrastrar mueve, arrastrar los bordes cambia fechas. La
 * validación final siempre es la base (move_booking_room).
 */
export function BookingInteractionProvider({
  hotelId,
  lines,
  rooms,
  blocks,
  weekend,
  canUpdate,
  canOperate,
  canCancel,
  children,
}: {
  hotelId: string;
  lines: DragLine[];
  rooms: DragRoom[];
  blocks: DragBlock[];
  /** Noches de fin de semana y regla de estadía mixta del hotel (E.130). */
  weekend: WeekendConfig;
  canUpdate: boolean;
  canOperate: boolean;
  canCancel: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const linesRef = useRef(lines);
  const blocksRef = useRef(blocks);
  useEffect(() => {
    linesRef.current = lines;
    blocksRef.current = blocks;
  }, [lines, blocks]);

  const [panelLineId, setPanelLineId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftMove | null>(null);
  const [acceptPrice, setAcceptPrice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    undo: (() => void) | null;
  } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickRef = useRef(false);

  const lineById = useMemo(
    () => new Map(lines.map((l) => [l.lineId, l])),
    [lines],
  );
  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const priceFor = useCallback(
    (line: DragLine, roomId: string, checkIn: string, checkOut: string) =>
      previewLinePrice(line, rooms.find((r) => r.id === roomId), checkIn, checkOut, weekend),
    [rooms, weekend],
  );

  const isValid = useCallback(
    (line: DragLine, roomId: string, checkIn: string, checkOut: string) => {
      if (checkIn >= checkOut) return false;
      const overlaps = (aIn: string, aOut: string, bIn: string, bOut: string) =>
        aIn < bOut && aOut > bIn;
      if (
        linesRef.current.some(
          (l) =>
            l.lineId !== line.lineId &&
            l.roomId === roomId &&
            overlaps(checkIn, checkOut, l.checkIn, l.checkOut),
        )
      ) {
        return false;
      }
      if (
        blocksRef.current.some(
          (b) =>
            (b.roomId === roomId || b.roomId === null) &&
            overlaps(checkIn, checkOut, b.checkIn, b.checkOut),
        )
      ) {
        return false;
      }
      return true;
    },
    [],
  );

  const showToast = useCallback(
    (text: string, undo: (() => void) | null) => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      setToast({ id: Date.now(), text, undo });
      toastTimer.current = setTimeout(() => setToast(null), 10_000);
    },
    [],
  );

  const doMoveRef = useRef<
    (move: DraftMove, accept: boolean, opts?: { undoLabel?: string; original?: DraftMove }) => Promise<boolean>
  >(async () => false);

  const doMove = useCallback(
    async (
      move: DraftMove,
      accept: boolean,
      opts?: { undoLabel?: string; original?: DraftMove },
    ): Promise<boolean> => {
      setBusy(true);
      try {
        const res = await fetch("/api/bookings/move", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            hotelId,
            lineId: move.line.lineId,
            roomId: move.roomId,
            checkIn: move.checkIn,
            checkOut: move.checkOut,
            acceptPriceChange: accept,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          oldTotalCents?: number;
          newTotalCents?: number;
        };
        if (!res.ok) {
          showToast(data.error ?? "No se pudo mover la reserva.", null);
          router.refresh();
          return false;
        }
        if (opts?.original) {
          const original = opts.original;
          showToast(opts.undoLabel ?? "Reserva movida", () => {
            void doMoveRef.current(original, true);
          });
        } else {
          showToast("Reserva movida", null);
        }
        setDraft(null);
        setPanelLineId(null);
        router.refresh();
        return true;
      } catch {
        showToast("No se pudo mover la reserva.", null);
        router.refresh();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [hotelId, router, showToast],
  );

  useEffect(() => {
    doMoveRef.current = doMove;
  }, [doMove]);

  // Con el panel de una reserva, una confirmación o un movimiento en curso, el
  // refresco automático espera (D-200).
  useEffect(() => {
    if (panelLineId || draft || busy) document.body.dataset.calBusyPanel = "1";
    else delete document.body.dataset.calBusyPanel;
  }, [panelLineId, draft, busy]);

  const confirmDraft = useCallback(() => {
    if (!draft) return;
    const original: DraftMove = {
      line: draft.line,
      roomId: draft.line.roomId,
      checkIn: draft.line.checkIn,
      checkOut: draft.line.checkOut,
    };
    void doMove(draft, acceptPrice, { original });
  }, [draft, acceptPrice, doMove]);

  const beginDrag = useCallback(
    (e: React.PointerEvent, line: DragLine, zone: "left" | "right" | "move") => {
      if (!canUpdate) return;
      const startX = e.clientX;
      const startY = e.clientY;
      const isTouch = e.pointerType === "touch";
      const pressAt = Date.now();
      let dragging = false;
      let current: DraftMove = {
        line,
        roomId: line.roomId,
        checkIn: line.checkIn,
        checkOut: line.checkOut,
      };
      let highlighted: HTMLElement[] = [];

      const cells = Array.from(
        document.querySelectorAll<HTMLElement>("td[data-room-id]"),
      );

      function clearHighlights() {
        for (const el of highlighted) {
          el.classList.remove("bg-emerald-200/70", "bg-red-300/70");
        }
        highlighted = [];
      }

      function applyHighlights(d: DraftMove, valid: boolean) {
        clearHighlights();
        const cls = valid ? "bg-emerald-200/70" : "bg-red-300/70";
        for (const el of cells) {
          const roomId = el.dataset.roomId;
          const day = el.dataset.day;
          if (roomId === d.roomId && day && day >= d.checkIn && day < d.checkOut) {
            el.classList.add(cls);
            highlighted.push(el);
          }
        }
      }

      function onMove(ev: PointerEvent) {
        const moved = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!dragging) {
          if (isTouch) {
            if (Date.now() - pressAt < 350) return;
          } else if (moved <= 4) {
            return;
          }
          dragging = true;
          document.body.dataset.calBusyDrag = "1";
        }
        const target = document.elementFromPoint(ev.clientX, ev.clientY);
        const cell = target?.closest?.<HTMLElement>("[data-room-id]");
        if (!cell?.dataset.day) return;
        const targetDay = cell.dataset.day;
        const targetRoom = cell.dataset.roomId ?? line.roomId;
        if (zone === "move") {
          const delta = diffDays(line.checkIn, targetDay);
          current = {
            line,
            roomId: targetRoom,
            checkIn: addDaysISO(line.checkIn, delta),
            checkOut: addDaysISO(line.checkOut, delta),
          };
        } else if (zone === "left") {
          current = { ...current, roomId: line.roomId, checkIn: targetDay };
        } else {
          current = { ...current, roomId: line.roomId, checkOut: addDaysISO(targetDay, 1) };
        }
        applyHighlights(current, isValid(current.line, current.roomId, current.checkIn, current.checkOut));
      }

      function onCancel() {
        // Cancelación del navegador (scroll táctil, drag nativo): aborta sin
        // abrir la confirmación.
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        clearHighlights();
        delete document.body.dataset.calBusyDrag;
      }

      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        clearHighlights();
        delete document.body.dataset.calBusyDrag;
        if (!dragging) return;
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 50);
        const changed =
          current.roomId !== line.roomId ||
          current.checkIn !== line.checkIn ||
          current.checkOut !== line.checkOut;
        if (!changed) return;
        if (!isValid(current.line, current.roomId, current.checkIn, current.checkOut)) {
          return; // Soltar en inválido: no pasa nada (la barra vuelve sola).
        }
        setAcceptPrice(false);
        setDraft({ ...current });
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    },
    [canUpdate, isValid],
  );

  const segmentClick = useCallback(
    (e: React.MouseEvent, line: DragLine) => {
      e.preventDefault();
      if (suppressClickRef.current) return;
      setPanelLineId(line.lineId);
    },
    [],
  );

  const ctx = useMemo<DragContextValue>(
    () => ({ beginDrag, segmentClick }),
    [beginDrag, segmentClick],
  );

  const panelLine = panelLineId ? lineById.get(panelLineId) : undefined;
  const draftNewPrice = draft ? priceFor(draft.line, draft.roomId, draft.checkIn, draft.checkOut) : 0;
  const draftOldPrice = draft?.line.linePriceCents ?? 0;
  const draftNewTotal = draft ? draft.line.totalCents - draftOldPrice + draftNewPrice : 0;
  const priceChanged = draft ? draftNewPrice !== draftOldPrice : false;
  const needsPriceConfirm = Boolean(
    draft && priceChanged && draft.line.paymentsCents > 0,
  );

  return (
    <DragContext.Provider value={ctx}>
      {children}

      {panelLine && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => setPanelLineId(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Reserva ${panelLine.code}`}
        >
          <aside
            className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-stone-500">{panelLine.code}</p>
                <h2 className="text-xl font-semibold">
                  {titleCaseName(panelLine.guestName) || "Huésped"}
                </h2>
                <p className="text-sm text-stone-600">
                  {roomById.get(panelLine.roomId)?.code ?? "—"} ·{" "}
                  {roomById.get(panelLine.roomId)?.categoryName ?? ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPanelLineId(null)}
                aria-label="Cerrar detalle"
                className="rounded-full border border-stone-300 px-3 py-1 text-sm transition-colors hover:bg-stone-100"
              >
                Cerrar
              </button>
            </div>

            <dl className="mt-4 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-stone-500">Fechas</dt>
                <dd>
                  {fmtDay(panelLine.checkIn)} → {fmtDay(panelLine.checkOut)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone-500">Estado</dt>
                <dd>
                  {panelLine.status === "checked_in"
                    ? "En casa"
                    : panelLine.status === "pending"
                      ? "Pendiente de pago"
                      : "Confirmada"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone-500">Total</dt>
                <dd className="font-mono tabular-nums">{formatMoney(panelLine.totalCents)}</dd>
              </div>
              {panelLine.origin === "web" && panelLine.depositCents !== null && (
                <div className="flex justify-between">
                  <dt className="text-stone-500">Seña esperada</dt>
                  <dd className="font-mono tabular-nums">{formatMoney(panelLine.depositCents)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-stone-500">Pagado</dt>
                <dd className="font-mono tabular-nums">{formatMoney(panelLine.paymentsCents)}</dd>
              </div>
              <div className="flex justify-between font-medium">
                <dt className="text-stone-500">Saldo</dt>
                <dd className="font-mono tabular-nums">
                  {formatMoney(
                    panelLine.totalCents + panelLine.chargesCents - panelLine.paymentsCents,
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-wrap gap-2">
              <Button href={`/dashboard/${hotelId}/bookings/cuenta/${panelLine.bookingId}`} size="sm">
                Abrir reserva
              </Button>
              {canOperate && panelLine.status === "confirmed" && (
                <form action={checkInBooking}>
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="bookingId" value={panelLine.bookingId} />
                  <input type="hidden" name="bookingCode" value={panelLine.code} />
                  <Button type="submit" size="sm" variant="secondary">
                    Check-in
                  </Button>
                </form>
              )}
              {canCancel && panelLine.status !== "checked_in" && (
                // Confirmación única (Paquete 20): pregunta en el mismo panel. Con el
                // panel abierto el refresco automático espera (A-54).
                <form action={cancelBooking} className="basis-full">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="bookingId" value={panelLine.bookingId} />
                  <ConfirmSubmit
                    look="link"
                    label="Cancelar reserva"
                    question={`¿Cancelar la reserva ${panelLine.code}? Libera la habitación.`}
                    confirmLabel="Sí, cancelar reserva"
                  />
                </form>
              )}
            </div>

            {canUpdate && (panelLine.status === "pending" || panelLine.status === "confirmed") && (
              <PanelMoveForm
                key={panelLine.lineId}
                line={panelLine}
                rooms={rooms}
                weekend={weekend}
                onMove={async (move, accept) => {
                  const ok = await doMove(move, accept, {
                    original: {
                      line: panelLine,
                      roomId: panelLine.roomId,
                      checkIn: panelLine.checkIn,
                      checkOut: panelLine.checkOut,
                    },
                  });
                  return ok;
                }}
              />
            )}
          </aside>
        </div>
      )}

      {draft && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirmar movimiento de reserva"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold">Confirmar movimiento</h2>
            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-stone-500">Fechas</dt>
                <dd className="text-right">
                  {fmtDay(draft.line.checkIn)} – {fmtDay(draft.line.checkOut)} →{" "}
                  <strong>
                    {fmtDay(draft.checkIn)} – {fmtDay(draft.checkOut)}
                  </strong>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-stone-500">Habitación</dt>
                <dd className="text-right">
                  {roomById.get(draft.line.roomId)?.code ?? "—"} →{" "}
                  <strong>{roomById.get(draft.roomId)?.code ?? "—"}</strong>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-stone-500">Noches</dt>
                <dd className="text-right">
                  {diffDays(draft.line.checkIn, draft.line.checkOut)} →{" "}
                  {diffDays(draft.checkIn, draft.checkOut)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-stone-500">Total</dt>
                <dd className="text-right">
                  {formatMoney(draft.line.totalCents)} →{" "}
                  <strong>{formatMoney(draftNewTotal)}</strong>
                  {priceChanged && (
                    <span className="block text-xs font-medium text-amber-800">
                      Diferencia:{" "}
                      {draftNewTotal - draft.line.totalCents >= 0 ? "+" : "−"}
                      {formatMoney(Math.abs(draftNewTotal - draft.line.totalCents))}
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            {needsPriceConfirm && (
              <label className="mt-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                <input
                  type="checkbox"
                  checked={acceptPrice}
                  onChange={(e) => setAcceptPrice(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand-800"
                />
                <span>
                  Esta reserva ya tiene pagos registrados ({formatMoney(draft.line.paymentsCents)})
                  y el precio cambia. Confirmo aplicar la diferencia a la cuenta (los montos ya
                  pagados no se modifican).
                </span>
              </label>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDraft(null)} disabled={busy}>
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={() => void confirmDraft()}
                disabled={busy || (needsPriceConfirm && !acceptPrice)}
                loading={busy}
              >
                Confirmar
              </Button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          key={toast.id}
          className="fixed bottom-5 left-1/2 z-[70] w-[min(92vw,420px)] -translate-x-1/2 overflow-hidden rounded-2xl bg-stone-900 text-white shadow-2xl"
          role="status"
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm font-medium">{toast.text}</p>
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  const undo = toast.undo;
                  setToast(null);
                  undo?.();
                }}
                className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-900 transition-colors hover:bg-stone-200"
              >
                Deshacer
              </button>
            )}
          </div>
          <div className="h-1 bg-white/20">
            <div
              className="h-full bg-brand-400"
              style={{ animation: "tuhotel-toastbar 10s linear forwards" }}
            />
          </div>
          <style>{`@keyframes tuhotel-toastbar { from { width: 100% } to { width: 0% } }`}</style>
        </div>
      )}
    </DragContext.Provider>
  );
}

function PanelMoveForm({
  line,
  rooms,
  weekend,
  onMove,
}: {
  line: DragLine;
  rooms: DragRoom[];
  weekend: WeekendConfig;
  onMove: (move: DraftMove, accept: boolean) => Promise<boolean>;
}) {
  const [roomId, setRoomId] = useState(line.roomId);
  const [checkIn, setCheckIn] = useState(line.checkIn);
  const [checkOut, setCheckOut] = useState(line.checkOut);
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);

  const room = rooms.find((r) => r.id === roomId);
  const nights = Math.max(0, diffDays(checkIn, checkOut));
  const newPrice = previewLinePrice(line, room, checkIn, checkOut, weekend);
  const newTotal = line.totalCents - line.linePriceCents + newPrice;
  const priceChanged = newPrice !== line.linePriceCents;
  const needsConfirm = priceChanged && line.paymentsCents > 0;

  return (
    <form
      className="mt-6 space-y-3 border-t border-stone-200 pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onMove({ line, roomId, checkIn, checkOut }, accept || !needsConfirm);
        setBusy(false);
      }}
    >
      <h3 className="text-sm font-semibold">Cambiar fechas / habitación</h3>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-stone-600">
          Ingreso
          <input
            type="date"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            required
            className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
        </label>
        <label className="text-xs text-stone-600">
          Salida
          <input
            type="date"
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            required
            className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
        </label>
      </div>
      <label className="text-xs text-stone-600">
        Habitación
        <select
          value={roomId}
          onChange={(e) => setRoomId(e.target.value)}
          className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
        >
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.code} · {r.categoryName}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-stone-500">
        Total: {formatMoney(line.totalCents)} → {formatMoney(newTotal)}
        {priceChanged && (
          <>
            {" "}
            (diferencia {newTotal - line.totalCents >= 0 ? "+" : "−"}
            {formatMoney(Math.abs(newTotal - line.totalCents))})
          </>
        )}
      </p>
      {needsConfirm && (
        <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <input
            type="checkbox"
            checked={accept}
            onChange={(e) => setAccept(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-brand-800"
          />
          <span>
            Ya hay pagos registrados y el precio cambia. Confirmo aplicar la
            diferencia (sin tocar lo ya pagado).
          </span>
        </label>
      )}
      <Button type="submit" size="sm" disabled={busy || nights < 1 || (needsConfirm && !accept)} loading={busy}>
        Mover reserva
      </Button>
    </form>
  );
}

/**
 * Segmento de una barra de reserva (una celda). Si hay línea real, el clic
 * abre el detalle rápido y se puede arrastrar (mover o cambiar bordes).
 */
export function DraggableSegment({
  line,
  href,
  title,
  className,
  style,
  canResizeLeft = false,
  canResizeRight = false,
  interactive = false,
  children,
}: {
  line: DragLine | null;
  href?: string;
  title?: string;
  className?: string;
  style?: React.CSSProperties;
  canResizeLeft?: boolean;
  canResizeRight?: boolean;
  interactive?: boolean;
  children?: ReactNode;
}) {
  const ctx = useContext(DragContext);

  function zoneFromEvent(e: React.PointerEvent): "left" | "right" | "move" {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (canResizeLeft && x <= 10) return "left";
    if (canResizeRight && x >= rect.width - 10) return "right";
    return "move";
  }

  const sharedProps = line
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if (interactive && ctx) ctx.beginDrag(e, line, zoneFromEvent(e));
        },
        onClick: (e: React.MouseEvent) => {
          if (interactive && ctx) ctx.segmentClick(e, line);
        },
        onDragStart: (e: React.DragEvent) => e.preventDefault(),
        draggable: false,
        style: { ...style, touchAction: interactive ? "none" : undefined },
      }
    : { style };

  if (href && !(interactive && line)) {
    return (
      <Link href={href} title={title} className={className} style={style}>
        {children}
      </Link>
    );
  }
  if (line) {
    return (
      <div
        title={title}
        className={`${className ?? ""} select-none`}
        {...sharedProps}
      >
        {children}
      </div>
    );
  }
  return (
    <div title={title} className={className} style={style}>
      {children}
    </div>
  );
}
