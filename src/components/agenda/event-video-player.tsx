"use client";

import { useState } from "react";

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

/**
 * Reproductor del detalle público con carga diferida: muestra el póster (o un
 * botón) y recién al tocar carga el video (YouTube/Vimeo/archivo), con sonido
 * permitido porque lo pidió la persona.
 */
export function EventVideoPlayer({
  videoUrl,
  posterUrl,
  title,
}: {
  videoUrl: string;
  posterUrl: string | null;
  title: string;
}) {
  const [started, setStarted] = useState(false);

  if (!started) {
    return (
      <button
        type="button"
        onClick={() => setStarted(true)}
        className="group relative block aspect-video w-full overflow-hidden rounded-2xl bg-stone-900"
        aria-label={`Reproducir video de ${title}`}
      >
        {posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={posterUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : null}
        <span className="absolute inset-0 flex items-center justify-center bg-black/35 transition-colors group-hover:bg-black/25">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-lg">
            <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7" fill="currentColor" aria-hidden="true">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
      </button>
    );
  }

  const yt = youtubeId(videoUrl);
  if (yt) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <iframe
          title={`Video de ${title}`}
          src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0`}
          className="absolute inset-0 h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }

  const vm = vimeoId(videoUrl);
  if (vm) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <iframe
          title={`Video de ${title}`}
          src={`https://player.vimeo.com/video/${vm}?autoplay=1`}
          className="absolute inset-0 h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <video
      src={videoUrl}
      poster={posterUrl ?? undefined}
      controls
      autoPlay
      playsInline
      className="aspect-video w-full rounded-2xl bg-black"
    />
  );
}
