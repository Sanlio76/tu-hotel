"use client";

import { useEffect, useRef, useState } from "react";

type Coords = { lat: number; lng: number };

export type MapMarker = { lat: number; lng: number; label: string };

/**
 * Botón que abre el mapa DENTRO del sistema (embed interactivo de
 * OpenStreetMap, sin salir a Google ni necesitar API key). Marca el evento,
 * el hotel (si tiene coordenadas) y, si el dispositivo lo permite, **tu
 * ubicación actual**. Adentro quedan las indicaciones de Google Maps desde
 * tu posición y el enlace externo, como respaldo. Sin coordenadas del
 * evento, se geocodifica el lugar+dirección con Nominatim.
 */
export function LocationMapButton({
  label = "Ver mapa",
  venueName,
  address,
  latitude,
  longitude,
  hotel,
  variant = "outline",
}: {
  label?: string;
  venueName?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Marcador del hotel (nombre + coordenadas) cuando se conocen. */
  hotel?: { name: string; latitude: number | null; longitude: number | null } | null;
  variant?: "primary" | "outline";
}) {
  const [open, setOpen] = useState(false);
  const propCoords =
    latitude != null && longitude != null ? { lat: latitude, lng: longitude } : null;
  const [fetchedCoords, setFetchedCoords] = useState<Coords | null>(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  const eventCoords = propCoords ?? fetchedCoords;

  const [userCoords, setUserCoords] = useState<Coords | null>(null);
  const [geoDenied, setGeoDenied] = useState(false);
  const geoRequestedRef = useRef(false);
  const geoUnsupported =
    typeof navigator !== "undefined" && !("geolocation" in navigator);

  const hotelCoords =
    hotel && hotel.latitude != null && hotel.longitude != null
      ? { lat: hotel.latitude, lng: hotel.longitude }
      : null;

  const query = [venueName, address].filter(Boolean).join(", ");

  // Geocodificación del evento cuando faltan coordenadas (solo al abrir).
  useEffect(() => {
    if (!open || propCoords || fetchedCoords || !query) return;
    let alive = true;
    fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`,
      { headers: { accept: "application/json" } },
    )
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((hits: Array<{ lat: string; lon: string }>) => {
        if (!alive) return;
        const hit = hits?.[0];
        if (hit) {
          setFetchedCoords({ lat: Number(hit.lat), lng: Number(hit.lon) });
        } else {
          setFetchFailed(true);
        }
      })
      .catch(() => {
        if (alive) setFetchFailed(true);
      });
    return () => {
      alive = false;
    };
    // Solo al abrir la primera vez que faltan coordenadas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Tu ubicación actual (GPS del dispositivo) para marcarla también.
  useEffect(() => {
    if (!open || geoRequestedRef.current) return;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    geoRequestedRef.current = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => setGeoDenied(true),
      { timeout: 8000, maximumAge: 60_000 },
    );
  }, [open]);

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

  const btnClass =
    variant === "primary"
      ? "inline-flex items-center gap-2 rounded-full bg-[var(--site-primary)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
      : "inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100";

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
              {!eventCoords && !fetchFailed && (
                <p className="flex h-72 items-center justify-center text-sm text-stone-500">
                  Buscando el lugar en el mapa…
                </p>
              )}
              {!eventCoords && fetchFailed && (
                <p className="flex h-72 items-center justify-center px-6 text-center text-sm text-stone-500">
                  No pudimos ubicar el lugar automáticamente. Abrilo en Google
                  Maps con el botón de abajo.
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
              {!userCoords && !geoDenied && !geoUnsupported && (
                <span>Buscando tu ubicación…</span>
              )}
              {(geoDenied || geoUnsupported) && (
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
