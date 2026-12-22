"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button, buttonClass } from "@/components/ui/button";
import { RoomNumber } from "@/components/ui/room-number";

/** Sin eventos externos que notificar: el toggle local manda. */
function subscribeNoop() {
  return () => {};
}

export type BookingCardAction =
  | { kind: "link"; label: string; href: string; external?: boolean; title?: string }
  | { kind: "toggle-detail"; label: string }
  | { kind: "toggle-pin"; label: string };

/**
 * Tarjeta de reserva de Recepción (etapa 1): el dibujo (habitación,
 * huésped, estadía y pago) va separado de las acciones y del detalle.
 * Sumar una acción nueva es agregar un descriptor a `actions`, sin
 * tocar esta pieza ni el encabezado. El detalle arranca colapsado y
 * se abre tocando la fila (botón del encabezado, teclado incluido), con
 * el botón principal o con «Código» (zona de PIN).
 */
export function ReceptionBookingCard({
  roomLabel,
  guestInfo,
  stayInfo,
  paymentInfo,
  actions = [],
  actionsLayout = "row",
  headerActions,
  detail,
  pinZone,
  detailLabel,
  defaultOpen = false,
  storageKey,
}: {
  roomLabel: string;
  guestInfo: ReactNode;
  stayInfo?: ReactNode;
  paymentInfo: ReactNode;
  actions?: BookingCardAction[];
  actionsLayout?: "row" | "grid-mobile";
  headerActions?: ReactNode;
  detail: ReactNode;
  pinZone?: ReactNode;
  detailLabel: string;
  /** Abrir de entrada (p. ej. búsqueda/escaneo con una sola reserva). */
  defaultOpen?: boolean;
  /** Clave para recordar abierto/cerrado tras cada acción (redirects). */
  storageKey: string;
}) {
  // El detalle abierto sobrevive a los redirects de las acciones de la
  // tarjeta (marcar llegada, guardar personas, reemitir, registrar pago):
  // se recuerda por reserva en sessionStorage. La lectura inicial va por
  // useSyncExternalStore (snapshot servidor/cliente sin efectos); el
  // toggle del usuario manda con su estado local.
  const storedOpen = useSyncExternalStore(
    subscribeNoop,
    () => {
      try {
        return window.sessionStorage.getItem(`${storageKey}:open`);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const [openOverride, setOpenOverride] = useState<boolean | null>(null);
  const [pinOverride, setPinOverride] = useState<boolean | null>(null);
  const open = openOverride ?? (storedOpen !== null ? storedOpen === "1" : defaultOpen);
  // La hoja del código (etapa 4) solo abre con el toque en «Código»: no se
  // reabre sola tras los redirects (el éxito vuelve con el aviso de reemisión).
  const pinOpen = pinOverride ?? false;

  // Abierta por búsqueda/escaneo único: se recuerda igual, para que siga
  // abierta tras los redirects de sus propias acciones.
  useEffect(() => {
    if (defaultOpen && storedOpen === null) {
      try {
        window.sessionStorage.setItem(`${storageKey}:open`, "1");
      } catch {}
    }
  }, [defaultOpen, storedOpen, storageKey]);

  function setOpenBoth(next: boolean) {
    setOpenOverride(next);
    try {
      window.sessionStorage.setItem(`${storageKey}:open`, next ? "1" : "0");
    } catch {}
  }

  function togglePin() {
    const next = !pinOpen;
    setPinOverride(next);
    try {
      window.sessionStorage.setItem(`${storageKey}:open`, "1");
    } catch {}
    setOpenOverride(true);
  }

  const actionClass = actionsLayout === "grid-mobile" ? "w-full sm:w-auto" : "";

  return (
    <li className="bg-[var(--rec-surface,#FFFFFF)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-3 sm:px-5">
        <button
          type="button"
          onClick={() => setOpenBoth(!open)}
          aria-expanded={open}
          aria-label={
            open
              ? `Ocultar detalle de la reserva ${detailLabel}`
              : `Ver detalle de la reserva ${detailLabel}`
          }
          className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0 rounded-[var(--rec-radius-btn,12px)] text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2 lg:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.2fr)]"
        >
          <RoomNumber label={roomLabel} className="row-span-2 self-center lg:row-span-1" />
          <span className="min-w-0">{guestInfo}</span>
          {stayInfo ? (
            <span className="hidden self-center lg:block">{stayInfo}</span>
          ) : null}
          <span className="col-start-2 lg:col-start-auto">{paymentInfo}</span>
        </button>
        {actions.length > 0 || headerActions ? (
          <div
            className={
              actionsLayout === "grid-mobile"
                ? "order-6 grid basis-full grid-cols-2 gap-2 sm:order-none sm:basis-auto sm:flex sm:flex-wrap"
                : "order-3 flex flex-wrap gap-2 self-center lg:order-none"
            }
          >
            {headerActions}
            {actions.map((action, i) =>
              action.kind === "link" ? (
                action.external ? (
                  <a
                    key={i}
                    href={action.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={action.title}
                    className={`${buttonClass("accentOutline", "touch")} ${actionClass}`}
                  >
                    {action.label}
                  </a>
                ) : (
                  <Link
                    key={i}
                    href={action.href}
                    title={action.title}
                    className={`${buttonClass("accentOutline", "touch")} ${actionClass}`}
                  >
                    {action.label}
                  </Link>
                )
              ) : action.kind === "toggle-pin" ? (
                <Button
                  key={i}
                  variant="accentOutline"
                  size="touch"
                  className={actionClass}
                  onClick={togglePin}
                  ariaExpanded={pinOpen}
                  ariaLabel={pinOpen ? "Cerrar código de cargo" : "Abrir código de cargo"}
                >
                  {action.label}
                </Button>
              ) : (
                <Button
                  key={i}
                  variant="accentOutline"
                  size="touch"
                  className={actionClass}
                  onClick={() => setOpenBoth(!open)}
                  ariaExpanded={open}
                  ariaLabel={open ? `Cerrar ${action.label.toLowerCase()}` : `Abrir ${action.label.toLowerCase()}`}
                >
                  {action.label}
                </Button>
              ),
            )}
          </div>
        ) : null}
      </div>
      {open ? (
        <div className="border-t border-[var(--rec-line,#E4E4DF)] px-3.5 py-3.5 sm:px-5">{detail}</div>
      ) : null}
      {pinZone && pinOpen ? (
        <BottomSheet open onClose={togglePin} title="Código de consumos">
          {pinZone}
          <button
            type="button"
            onClick={togglePin}
            className="mt-3 flex min-h-[var(--rec-control-h,44px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] border border-[var(--rec-line,#E4E4DF)] bg-white text-base font-semibold text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            Cancelar
          </button>
        </BottomSheet>
      ) : null}
    </li>
  );
}
