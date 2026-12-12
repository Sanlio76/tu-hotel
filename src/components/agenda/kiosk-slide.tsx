"use client";

import { useState, useSyncExternalStore } from "react";

export type KioskSlideData = {
  title: string;
  imageUrl: string | null;
  videoUrl: string | null;
  bgUrl: string | null;
  logoUrl: string | null;
  nextDateText: string | null;
  venueName: string;
  address: string | null;
  description: string | null;
  isFree: boolean;
  priceText: string | null;
  layout: string;
  descriptionPos: string;
  accentColor: string | null;
};

function youtubeId(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/,
  );
  return match?.[1] ?? null;
}

function vimeoId(url: string): string | null {
  const match = url.match(/vimeo\.com\/(?:video\/)?(\d{6,})/);
  return match?.[1] ?? null;
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

function VideoEmbed({ url, poster }: { url: string; poster: string | null }) {
  const reduced = usePrefersReducedMotion();
  if (reduced && poster) {
    // Sin movimiento: solo el póster, sin autoplay de video.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />;
  }
  const yt = youtubeId(url);
  if (yt) {
    return (
      <iframe
        title="Video del evento"
        src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=1&loop=1&playlist=${yt}&controls=0&playsinline=1`}
        className="absolute inset-0 h-full w-full"
        allow="autoplay; encrypted-media; picture-in-picture"
      />
    );
  }
  const vm = vimeoId(url);
  if (vm) {
    return (
      <iframe
        title="Video del evento"
        src={`https://player.vimeo.com/video/${vm}?autoplay=1&muted=1&loop=1&background=1`}
        className="absolute inset-0 h-full w-full"
        allow="autoplay; encrypted-media; picture-in-picture"
      />
    );
  }
  // Archivo propio (mp4/webm del bucket): el resto ya lo filtró la base/render.
  return (
    <video
      src={url}
      poster={poster ?? undefined}
      autoPlay={!reduced}
      muted
      loop
      playsInline
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

/**
 * Render del slide del kiosco según el diseño elegido para el evento.
 * Se usa en el kiosco real y en las vistas previas de los formularios.
 */
export function KioskSlide({
  event,
  onMediaClick,
}: {
  event: KioskSlideData;
  /** Tocar la foto/video (kiosco: expandir). Sin esto, el slide no es interactivo. */
  onMediaClick?: () => void;
}) {
  const [descExpanded, setDescExpanded] = useState(false);
  const mediaProps = onMediaClick
    ? {
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
          onMediaClick();
        },
        className: "cursor-zoom-in",
        role: "button" as const,
        tabIndex: 0,
        "aria-label": "Ampliar foto",
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === "Enter") {
            e.stopPropagation();
            onMediaClick();
          }
        },
      }
    : {};
  const accent = event.accentColor ?? undefined;
  const showDescription =
    event.descriptionPos !== "hidden" && Boolean(event.description?.trim());
  const bgImage = event.bgUrl ?? event.imageUrl;

  const badge = event.isFree ? (
    <span
      className="rounded-full px-4 py-1.5 text-lg font-semibold text-white"
      style={{ backgroundColor: accent ?? "#10b981" }}
    >
      Gratis
    </span>
  ) : event.priceText ? (
    <span
      className="rounded-full px-4 py-1.5 text-lg font-semibold text-white"
      style={{ backgroundColor: accent ?? "#0284c7" }}
    >
      {event.priceText}
    </span>
  ) : null;

  const logo = event.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={event.logoUrl}
      alt="Logo del evento"
      className={`absolute top-4 z-10 h-[72px] w-auto max-w-[60%] rounded-xl bg-white/85 object-contain p-1.5 ${
        event.layout === "centrado" ? "left-1/2 -translate-x-1/2" : "left-4"
      }`}
    />
  ) : null;

  const textBlock = (centered: boolean) => (
    <div className={`space-y-3 ${centered ? "text-center" : ""}`}>
      <div className={`flex flex-wrap items-center gap-3 ${centered ? "justify-center" : ""}`}>
        <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">{event.title}</h2>
        {badge}
      </div>
      {event.nextDateText && <p className="text-2xl text-stone-200">{event.nextDateText}</p>}
      <p className="text-xl text-stone-300">
        {event.venueName}
        {event.address ? ` · ${event.address}` : ""}
      </p>
      {showDescription && (
        <div className="max-w-2xl">
          <p
            className={`text-xl leading-snug text-stone-200 ${
              descExpanded ? "" : "line-clamp-3"
            }`}
          >
            {event.description}
          </p>
          {(event.description?.length ?? 0) > 180 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDescExpanded((v) => !v);
              }}
              className="mt-1 text-base font-medium text-white underline underline-offset-4"
            >
              {descExpanded ? "Ver menos" : "Ver más"}
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (event.layout === "fondo_completo" || event.layout === "centrado") {
    const centered = event.layout === "centrado";
    return (
      <div className="relative h-full w-full overflow-hidden bg-stone-950 text-white">
        <div {...mediaProps} className="absolute inset-0 cursor-zoom-in">
          {event.videoUrl ? (
            <VideoEmbed url={event.videoUrl} poster={bgImage} />
          ) : bgImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bgImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : null}
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-black/25" />
        {logo}
        <div
          className={`absolute inset-x-0 bottom-0 p-8 sm:p-12 ${
            centered ? "flex items-end justify-center pb-[16%]" : ""
          }`}
        >
          {textBlock(centered)}
        </div>
      </div>
    );
  }

  if (event.layout === "inverso") {
    return (
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-stone-950 text-white">
        {logo}
        <div className="p-8 pb-0 pt-24 sm:p-12 sm:pb-0 sm:pt-28">{textBlock(false)}</div>
        <div {...mediaProps} className="relative mt-6 min-h-0 flex-1 cursor-zoom-in">
          {event.videoUrl ? (
            <VideoEmbed url={event.videoUrl} poster={bgImage} />
          ) : bgImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bgImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : null}
        </div>
      </div>
    );
  }

  // clásico: imagen arriba, texto abajo
  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-stone-950 text-white">
      <div {...mediaProps} className="relative max-h-[55%] min-h-0 flex-1 cursor-zoom-in">
        {event.videoUrl ? (
          <VideoEmbed url={event.videoUrl} poster={bgImage} />
        ) : bgImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={bgImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center bg-stone-900 text-2xl text-stone-500">
            tuhotel · Agenda
          </div>
        )}
        {logo}
      </div>
      <div className="p-8 sm:p-12">{textBlock(false)}</div>
    </div>
  );
}
