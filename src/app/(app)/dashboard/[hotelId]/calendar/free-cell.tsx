"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

type DragState = { roomId: string; start: string; end: string } | null;
type Selection = { roomId: string; start: string; end: string } | null;

const DragContext = createContext<{
  startDrag: (roomId: string, day: string) => void;
  enterCell: (roomId: string, day: string) => void;
  isSelected: (roomId: string, day: string) => boolean;
  consumeSuppressClick: () => boolean;
} | null>(null);

function nextDayISO(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const next = new Date(y, m - 1, d + 1);
  const mm = String(next.getMonth() + 1).padStart(2, "0");
  const dd = String(next.getDate()).padStart(2, "0");
  return `${next.getFullYear()}-${mm}-${dd}`;
}

/**
 * Arrastre sobre celdas libres de una misma habitación: al soltar, navega a la
 * reserva nueva con el rango completo precargado. El clic simple usa el href
 * normal (un día, salida al día siguiente).
 */
export function CalendarDragProvider({
  hotelId,
  newTab = false,
  children,
}: {
  hotelId: string;
  /** Pantalla completa: la reserva nueva se abre en otra pestaña. */
  newTab?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const dragRef = useRef<DragState>(null);
  const suppressClickRef = useRef(false);
  const [selection, setSelection] = useState<Selection>(null);

  const startDrag = useCallback((roomId: string, day: string) => {
    dragRef.current = { roomId, start: day, end: day };
    setSelection(dragRef.current);
  }, []);

  const enterCell = useCallback((roomId: string, day: string) => {
    const drag = dragRef.current;
    if (!drag || drag.roomId !== roomId) return;
    if (drag.end !== day) {
      drag.end = day;
      setSelection({ ...drag });
    }
  }, []);

  const isSelected = useCallback(
    (roomId: string, day: string) =>
      selection !== null &&
      selection.roomId === roomId &&
      day >= selection.start &&
      day <= selection.end,
    [selection],
  );

  const consumeSuppressClick = useCallback(() => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    function onMouseUp() {
      const drag = dragRef.current;
      dragRef.current = null;
      setSelection(null);
      if (!drag) return;
      const [start, end] =
        drag.start <= drag.end ? [drag.start, drag.end] : [drag.end, drag.start];
      if (end > start) {
        suppressClickRef.current = true;
        const qs = new URLSearchParams({
          roomId: drag.roomId,
          checkIn: start,
          checkOut: nextDayISO(end),
        });
        const url = `/dashboard/${hotelId}/bookings/new?${qs.toString()}`;
        if (newTab) window.open(url, "_blank", "noopener");
        else router.push(url);
      }
    }
    window.addEventListener("mouseup", onMouseUp);
    return () => window.removeEventListener("mouseup", onMouseUp);
  }, [hotelId, newTab, router]);

  // Mientras se arrastra una selección, el refresco automático espera (D-200).
  useEffect(() => {
    if (selection) document.body.dataset.calBusySelect = "1";
    else delete document.body.dataset.calBusySelect;
  }, [selection]);

  return (
    <DragContext.Provider
      value={{ startDrag, enterCell, isSelected, consumeSuppressClick }}
    >
      {children}
    </DragContext.Provider>
  );
}

/** Celda libre clicable/arrastrable hacia la reserva nueva precargada. */
export function FreeCellLink({
  hotelId,
  roomId,
  day,
  className = "",
  title,
  newTab = false,
}: {
  hotelId: string;
  roomId: string;
  day: string;
  newTab?: boolean;
  className?: string;
  title?: string;
}) {
  const ctx = useContext(DragContext);
  const selected = ctx?.isSelected(roomId, day) ?? false;
  const qs = new URLSearchParams({
    roomId,
    checkIn: day,
    checkOut: nextDayISO(day),
  });

  return (
    <a
      href={`/dashboard/${hotelId}/bookings/new?${qs.toString()}`}
      title={title ?? `Nueva reserva desde el ${day}`}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noopener" : undefined}
      onDragStart={(e) => e.preventDefault()}
      onMouseDown={(e) => {
        if (e.button === 0) ctx?.startDrag(roomId, day);
      }}
      onMouseEnter={() => ctx?.enterCell(roomId, day)}
      onClick={(e) => {
        if (ctx?.consumeSuppressClick()) e.preventDefault();
      }}
      className={`select-none ${className} ${selected ? "bg-brand-200" : ""}`}
    />
  );
}
