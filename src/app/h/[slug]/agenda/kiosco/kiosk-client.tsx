"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

import { LocationMapButton } from "@/components/agenda/location-map";

export type KioskEvent = {
  id: string;
  title: string;
  imageUrl: string | null;
  nextDateText: string | null;
  venueName: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  isFree: boolean;
  priceText: string | null;
  ticketUrl: string | null;
};

/**
 * Kiosco de agenda: pantalla completa con carrusel automático. A los 60 s
 * sin uso vuelve al inicio. Los links externos no se abren: muestran un QR
 * para seguir en el celular. QR fijo «Llevate la agenda» siempre visible.
 * Sin formularios ni datos personales.
 */
export function KioskClient({
  events,
  agendaUrl,
  hotelSlug,
  emptyText,
  takeawayText,
}: {
  events: KioskEvent[];
  agendaUrl: string;
  hotelSlug: string;
  emptyText: string;
  takeawayText: string;
}) {
  const [index, setIndex] = useState(0);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [qrState, setQrState] = useState<{ forUrl: string; dataUrl: string }>({
    forUrl: "",
    dataUrl: "",
  });
  const [fixedQr, setFixedQr] = useState("");
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countedRef = useRef<Set<string>>(new Set());

  const resetIdle = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      setIndex(0);
      setQrFor(null);
    }, 60_000);
  }, []);

  // Carrusel automático (8 s por evento) + reinicio por inactividad (60 s).
  useEffect(() => {
    if (events.length <= 1) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % events.length);
    }, 8000);
    return () => clearInterval(id);
  }, [events.length]);

  useEffect(() => {
    const wake = () => {
      resetIdle();
      if (qrFor) setQrFor(null);
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    window.addEventListener("touchstart", wake);
    resetIdle();
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("touchstart", wake);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [resetIdle, qrFor]);

  // QR fijo «Llevate la agenda».
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(agendaUrl, { margin: 1, width: 160 })
      .then((url) => {
        if (alive) setFixedQr(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [agendaUrl]);

  // QR del link elegido (entradas).
  useEffect(() => {
    if (!qrFor) return;
    let alive = true;
    const target = qrFor;
    QRCode.toDataURL(target, { margin: 1, width: 240 })
      .then((dataUrl) => {
        if (alive) setQrState({ forUrl: target, dataUrl });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [qrFor]);
  const qrDataUrl = qrFor && qrState.forUrl === qrFor ? qrState.dataUrl : "";

  const current = events[index] ?? events[0];

  // Vista en kiosco: se cuenta una vez por evento y sesión.
  useEffect(() => {
    if (!current || countedRef.current.has(current.id)) return;
    countedRef.current.add(current.id);
    fetch("/api/agenda/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId: current.id,
        hotelSlug,
        kind: "kiosk_views",
      }),
      keepalive: true,
    }).catch(() => {});
  }, [current, hotelSlug]);

  if (!current) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-8 text-center text-xl">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-stone-950 text-white">
      <div
        onClick={() => setIndex((i) => (i + 1) % events.length)}
        className="flex flex-1 cursor-pointer flex-col text-left"
        role="button"
        tabIndex={0}
        aria-label="Siguiente evento"
        onKeyDown={(e) => {
          if (e.key === "Enter") setIndex((i) => (i + 1) % events.length);
        }}
      >
        {current.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={current.imageUrl}
            alt=""
            className="max-h-[55dvh] w-full flex-1 object-cover"
          />
        ) : (
          <div className="flex max-h-[55dvh] w-full flex-1 items-center justify-center bg-stone-900 text-2xl text-stone-500">
            tuhotel · Agenda
          </div>
        )}
        <div className="space-y-3 p-8 sm:p-12">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
              {current.title}
            </h1>
            {current.isFree ? (
              <span className="rounded-full bg-emerald-500 px-4 py-1.5 text-lg font-semibold text-white">
                Gratis
              </span>
            ) : current.priceText ? (
              <span className="rounded-full bg-sky-600 px-4 py-1.5 text-lg font-semibold text-white">
                {current.priceText}
              </span>
            ) : null}
          </div>
          {current.nextDateText && (
            <p className="text-2xl text-stone-300">{current.nextDateText}</p>
          )}
          <p className="text-xl text-stone-400">
            {current.venueName}
            {current.address ? ` · ${current.address}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <span onClick={(e) => e.stopPropagation()}>
              <LocationMapButton
                label="Ver ubicación"
                venueName={current.venueName}
                address={current.address}
                latitude={current.latitude}
                longitude={current.longitude}
              />
            </span>
          {current.ticketUrl && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                setQrFor(current.ticketUrl);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation();
                  setQrFor(current.ticketUrl);
                }
              }}
              className="mt-2 inline-flex rounded-full bg-white px-6 py-3 text-lg font-medium text-stone-900"
            >
              Entradas →
            </span>
          )}
          </div>
        </div>
      </div>

      {/* Indicadores del carrusel */}
      {events.length > 1 && (
        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-2">
          {events.map((e, i) => (
            <span
              key={e.id}
              className={`h-2.5 rounded-full transition-all ${
                i === index ? "w-8 bg-white" : "w-2.5 bg-white/40"
              }`}
            />
          ))}
        </div>
      )}

      {/* QR fijo: llevate la agenda */}
      <div className="absolute right-4 top-4 flex flex-col items-center gap-1 rounded-2xl bg-white p-3 text-stone-900 shadow-lg">
        {fixedQr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fixedQr} alt={takeawayText} className="h-24 w-24" />
        )}
        <span className="text-xs font-semibold">{takeawayText}</span>
      </div>

      {/* QR de un link externo (no se abre en el kiosco) */}
      {qrFor && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-6"
          onClick={() => setQrFor(null)}
          role="dialog"
          aria-modal="true"
          aria-label={takeawayText}
        >
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-white p-8 text-center text-stone-900">
            {qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt="QR" className="h-56 w-56" />
            )}
            <p className="max-w-xs text-sm">
              Escaneá con tu celular para abrir el enlace.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
