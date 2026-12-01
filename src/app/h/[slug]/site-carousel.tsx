"use client";

import { useState } from "react";

import type { CarouselImage } from "@/lib/website";

/**
 * Carrusel manual del sitio público. No usa autoplay: el visitante decide
 * cuándo avanzar. Las imágenes pueden ser JPG, PNG, WebP o GIF animado.
 */
export function SiteCarousel({ images }: { images: CarouselImage[] }) {
  const [index, setIndex] = useState(0);

  if (images.length === 0) return null;

  const active = Math.min(index, images.length - 1);
  const current = images[active];

  function move(delta: number) {
    setIndex((i) => (i + delta + images.length) % images.length);
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-xl bg-stone-900"
      role="region"
      aria-roledescription="carrusel"
      aria-label="Galería de fotos"
    >
      {images.map((image, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${image.url}-${i}`}
          src={image.url}
          alt={image.alt ?? ""}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
            i === active ? "opacity-100" : "opacity-0"
          }`}
          loading={i === 0 ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
        />
      ))}

      {images.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => move(-1)}
            aria-label="Foto anterior"
            className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-lg text-white backdrop-blur transition-colors hover:bg-black/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => move(1)}
            aria-label="Foto siguiente"
            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-lg text-white backdrop-blur transition-colors hover:bg-black/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            ›
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {images.map((image, i) => (
              <button
                key={`dot-${image.url}-${i}`}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Ir a la foto ${i + 1}`}
                aria-current={i === active ? "true" : undefined}
                className={`h-2.5 w-2.5 rounded-full transition-colors ${
                  i === active ? "bg-white" : "bg-white/45 hover:bg-white/75"
                }`}
              />
            ))}
          </div>
          <p className="sr-only" aria-live="polite">
            {`Foto ${active + 1} de ${images.length}: ${current.alt ?? "sin descripción"}`}
          </p>
        </>
      )}
    </div>
  );
}
