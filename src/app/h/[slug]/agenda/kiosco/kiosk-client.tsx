"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

import { trackAgendaAction } from "@/lib/agenda/track-client";
import { KioskSlide } from "@/components/agenda/kiosk-slide";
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
  description: string | null;
  videoUrl: string | null;
  bgUrl: string | null;
  logoUrl: string | null;
  kioskLayout: string;
  kioskDescriptionPos: string;
  kioskAccentColor: string | null;
  contactWhatsapp: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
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
  hotel,
  emptyText,
  takeawayText,
}: {
  events: KioskEvent[];
  agendaUrl: string;
  hotelSlug: string;
  hotel?: { name: string; latitude: number | null; longitude: number | null } | null;
  emptyText: string;
  takeawayText: string;
}) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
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

  // Carrusel automático (8 s por evento); se pausa con la foto expandida o un QR abierto.
  useEffect(() => {
    if (events.length <= 1 || expanded || qrFor) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % events.length);
    }, 8000);
    return () => clearInterval(id);
  }, [events.length, expanded, qrFor]);

  useEffect(() => {
    const wake = () => {
      resetIdle();
      if (expanded) {
        setExpanded(false);
        return;
      }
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
  }, [resetIdle, qrFor, expanded]);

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

  // Contactos activos del evento: en el kiosco no se abren, se muestran en QR.
  const contactLinks: Array<{ label: string; url: string }> = current
    ? [
        current.contactWhatsapp
          ? {
              label: "WhatsApp",
              url: `https://wa.me/${current.contactWhatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
                `Hola, vi ${current.title} en ${hotel?.name ?? "tuhotel"}`,
              )}`,
            }
          : null,
        current.contactPhone
          ? {
              label: "Llamar",
              url: `tel:${current.contactPhone.replace(/\s+/g, "")}`,
            }
          : null,
        current.contactEmail
          ? {
              label: "Email",
              url: `mailto:${current.contactEmail}?subject=${encodeURIComponent(`Consulta por ${current.title}`)}`,
            }
          : null,
      ].filter((x): x is { label: string; url: string } => x !== null)
    : [];

  // Vista en kiosco: se cuenta una vez por evento y sesión.
  useEffect(() => {
    if (!current || countedRef.current.has(current.id)) return;
    countedRef.current.add(current.id);
    void trackAgendaAction(current.id, hotelSlug, "kiosk_views");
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
        <div className="relative min-h-0 flex-1">
          <KioskSlide
            event={{
              title: current.title,
              imageUrl: current.imageUrl,
              videoUrl: current.videoUrl,
              bgUrl: current.bgUrl,
              logoUrl: current.logoUrl,
              nextDateText: current.nextDateText,
              venueName: current.venueName,
              address: current.address,
              description: current.description,
              isFree: current.isFree,
              priceText: current.priceText,
              layout: current.kioskLayout,
              descriptionPos: current.kioskDescriptionPos,
              accentColor: current.kioskAccentColor,
            }}
            onMediaClick={current.imageUrl ? () => setExpanded(true) : undefined}
          />
        </div>
        <div className="p-4 sm:px-12 sm:pb-14">
          <div className="flex flex-wrap items-center gap-3">
            <span onClick={(e) => e.stopPropagation()}>
              <LocationMapButton
                label="Ver ubicación"
                venueName={current.venueName}
                address={current.address}
                latitude={current.latitude}
                longitude={current.longitude}
                hotel={hotel ?? null}
                allowGeolocation={false}
              />
            </span>
          {contactLinks.map(({ label, url }) => (
            <span
              key={label}
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                setQrFor(url);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation();
                  setQrFor(url);
                }
              }}
              className="inline-flex rounded-full border border-white/40 px-5 py-2.5 text-base font-medium text-white transition-colors hover:bg-white/10"
            >
              {label}
            </span>
          ))}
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

      {/* Foto expandida (tocar la imagen la abre; tocarla o Esc la cierra) */}
      {expanded && current.imageUrl && (
        <div
          className="fixed inset-0 z-[60] flex cursor-zoom-out flex-col items-center justify-center gap-3 bg-black/95 p-4"
          onClick={() => setExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label={current.title}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={current.imageUrl}
            alt={current.title}
            className="max-h-[82dvh] w-auto max-w-full object-contain"
          />
          <p className="text-center text-lg font-medium text-white">{current.title}</p>
          <p className="text-sm text-stone-400">Tocá la foto para cerrar</p>
        </div>
      )}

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
