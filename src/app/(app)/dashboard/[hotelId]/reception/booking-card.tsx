"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

import { Button, buttonClass } from "@/components/ui/button";
import { RoomNumber } from "@/components/ui/room-number";

/**
 * Tarjeta de reserva de Recepción (etapa 1): el dibujo (habitación,
 * huésped, estadía y pago) va separado de las acciones y del detalle.
 * Sumar una acción nueva es agregar un descriptor a `actions`, sin
 * tocar esta pieza ni el encabezado. El detalle arranca colapsado y
 * se despliega con el botón principal, el de «Código» (zona de PIN) o
 * el desplegable del encabezado.
 */
export type BookingCardAction =
  | { kind: "link"; label: string; href: string; external?: boolean; title?: string }
  | { kind: "toggle-detail"; label: string }
  | { kind: "toggle-pin"; label: string };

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
}) {
  const [open, setOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);

  function togglePin() {
    setPinOpen((v) => !v);
    setOpen(true);
  }

  const actionClass = actionsLayout === "grid-mobile" ? "w-full sm:w-auto" : "";

  return (
    <li className="overflow-hidden rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] shadow-sm sm:rounded-none sm:border-0 sm:shadow-none">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3.5 sm:px-5">
        <RoomNumber label={roomLabel} />
        <div className="min-w-0 flex-1">{guestInfo}</div>
        {stayInfo ? (
          <div className="hidden w-44 shrink-0 self-center lg:block">{stayInfo}</div>
        ) : null}
        <div className="order-5 basis-full pl-[70px] lg:order-none lg:basis-48 lg:pl-0">
          {paymentInfo}
        </div>
        {actions.length > 0 || headerActions ? (
          <div
            className={
              actionsLayout === "grid-mobile"
                ? "order-6 grid basis-full grid-cols-2 gap-2 sm:order-none sm:basis-auto sm:flex sm:flex-wrap"
                : "order-3 flex flex-wrap gap-2 lg:order-none"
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
                  onClick={() => setOpen((v) => !v)}
                  ariaExpanded={open}
                  ariaLabel={open ? `Cerrar ${action.label.toLowerCase()}` : `Abrir ${action.label.toLowerCase()}`}
                >
                  {action.label}
                </Button>
              ),
            )}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={
            open
              ? `Ocultar detalle de la reserva ${detailLabel}`
              : `Ver detalle de la reserva ${detailLabel}`
          }
          className="order-2 grid min-h-[var(--rec-control-h,44px)] min-w-[var(--rec-control-h,44px)] shrink-0 place-items-center self-start rounded-[var(--rec-radius-btn,12px)] text-[var(--rec-muted,#5C6663)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 lg:order-none"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`transition-transform ${open ? "rotate-180" : ""}`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
      {open ? (
        <div className="border-t border-[var(--rec-line,#E4E4DF)] px-3.5 py-3.5 sm:px-5">
          {pinZone && pinOpen ? <div className="mb-3">{pinZone}</div> : null}
          {detail}
        </div>
      ) : null}
    </li>
  );
}
