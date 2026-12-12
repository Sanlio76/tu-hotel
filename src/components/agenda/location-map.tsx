"use client";

import { useEffect, useState } from "react";

type Coords = { lat: number; lng: number };

export type MapMarker = { lat: number; lng: number; label: string };

/**
 * Botón que abre el mapa DENTRO del sistema (embed interactivo de
 * OpenStreetMap, sin salir a Google ni necesitar API key). Marca el evento,
 * el hotel (si tiene coordenadas) y, solo si la persona lo pide con el botón
 * «Marcar mi ubicación», su posición actual. Las coordenadas del evento se
 * geocodifican una sola vez en el servidor al guardar (nunca desde acá).
 * En el kiosco se pasa `allowGeolocation={false}`: sin GPS, solo hotel+evento.
 * Adentro quedan las indicaciones de Google Maps y el enlace externo.
 */
export function LocationMapButton({
  label = "Ver mapa",
  venueName,
  address,
  latitude,
  longitude,
  hotel,
  variant = "outline",
  allowGeolocation = true,
  size = "md",
}: {
  label?: string;
  venueName?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Marcador del hotel (nombre + coordenadas) cuando se conocen. */
  hotel?: { name: string; latitude: number | null; longitude: number | null } | null;
  variant?: "primary" | "outline";
  /** Pedir GPS solo tras un clic explícito; false en el kiosco. */
  allowGeolocation?: boolean;
  /** lg = botones grandes de pantalla táctil (mín. 56 px de alto). */
  size?: "md" | "lg";
}) {
  const [open, setOpen] = useState(false);
  const eventCoords =
    latitude != null && longitude != null ? { lat: latitude, lng: longitude } : null;

  const [userCoords, setUserCoords] = useState<Coords | null>(null);
  const [geoDenied, setGeoDenied] = useState(false);
  const [geoAsking, setGeoAsking] = useState(false);

  const hotelCoords =
    hotel && hotel.latitude != null && hotel.longitude != null
      ? { lat: hotel.latitude, lng: hotel.longitude }
      : null;

  const query = [venueName, address].filter(Boolean).join(", ");

  function requestMyLocation() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoDenied(true);
      return;
    }
    setGeoAsking(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoAsking(false);
      },
      () => {
        setGeoDenied(true);
        setGeoAsking(false);
      },
      { timeout: 8000, maximumAge: 60_000 },
    );
  }

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const markers: MapMarker[] = [];
  if (eventCoords) markers.push({ ...eventCoords, label: venueName || "Evento" });
  if (hotelCoords) markers.push({ ...hotelCoords, label: hotel!.name });
  if (userCoords) markers.push({ ...userCoords, label: "Tu ubicación" });

  const embedSrc = (() => {
    if (markers.length === 0) return null;
    const lats = markers.map((m) => m.lat);
    const lngs = markers.map((m) => m.lng);
    const spanLat = Math.max(...lats) - Math.min(...lats);
    const spanLng = Math.max(...lngs) - Math.min(...lngs);
    const padLat = Math.max(0.004, spanLat * 0.25);
    const padLng = Math.max(0.008, spanLng * 0.25);
    const bbox = `${Math.min(...lngs) - padLng}%2C${Math.min(...lats) - padLat}%2C${Math.max(...lngs) + padLng}%2C${Math.max(...lats) + padLat}`;
    const markerParams = markers
      .map((m) => `&marker=${m.lat}%2C${m.lng}`)
      .join("");
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik${markerParams}`;
  })();

  const destination = eventCoords
    ? `${eventCoords.lat},${eventCoords.lng}`
    : encodeURIComponent(query);
  const directionsUrl = userCoords
    ? `https://www.google.com/maps/dir/?api=1&origin=${userCoords.lat},${userCoords.lng}&destination=${destination}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
  const searchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

  const sizeClass =
    size === "lg"
      ? "min-h-14 px-6 py-3.5 text-base"
      : "px-4 py-2 text-sm";
  const btnClass =
    variant === "primary"
      ? `inline-flex items-center justify-center gap-2 rounded-full bg-[var(--site-primary)] font-medium text-white transition-opacity hover:opacity-90 ${sizeClass}`
      : `inline-flex items-center justify-center gap-2 rounded-full border border-stone-300 bg-white font-medium text-stone-700 transition-colors hover:bg-stone-100 ${sizeClass}`;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnClass}>
        {label}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={label}
          onClick={() => setOpen(false)}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white text-stone-900 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <p className="min-w-0 truncate text-sm font-semibold">
                {query || "Ubicación del evento"}
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar mapa"
                className="rounded-full border border-stone-300 px-3 py-1 text-sm transition-colors hover:bg-stone-100"
              >
                Cerrar
              </button>
            </div>

            <div className="min-h-72 flex-1 bg-stone-100">
              {!eventCoords && !hotelCoords && (
                <p className="flex h-72 items-center justify-center px-6 text-center text-sm text-stone-500">
                  Este evento todavía no tiene coordenadas cargadas. Abrilo en
                  Google Maps con el botón de abajo.
                </p>
              )}
              {embedSrc && (
                <iframe
                  title={`Mapa de ${query}`}
                  src={embedSrc}
                  className="h-[55dvh] w-full border-0"
                  loading="lazy"
                />
              )}
            </div>

            {/* Leyenda de marcadores */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pt-3 text-xs text-stone-600">
              {markers.map((m, i) => (
                <span key={`${m.label}-${i}`} className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600" />
                  {m.label}
                </span>
              ))}
              {allowGeolocation && !userCoords && !geoDenied && (
                <button
                  type="button"
                  onClick={requestMyLocation}
                  disabled={geoAsking}
                  className="rounded-full border border-stone-300 px-3 py-1 font-medium transition-colors hover:bg-stone-100 disabled:opacity-50"
                >
                  {geoAsking ? "Buscando tu ubicación…" : "Marcar mi ubicación"}
                </button>
              )}
              {geoDenied && (
                <span>Tu ubicación: no disponible (permiso denegado).</span>
              )}
              <span className="text-stone-400">El mapa se puede mover y acercar.</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 px-5 py-3">
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-stone-700"
              >
                Cómo llegar desde tu ubicación
              </a>
              <a
                href={searchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100"
              >
                Abrir en Google Maps
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
