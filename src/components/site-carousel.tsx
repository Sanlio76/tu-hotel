"use client";

import { useState } from "react";

import type { CarouselImage, CarouselStyle } from "@/lib/website";

type SiteCarouselProps = {
  images: CarouselImage[];
  variant?: CarouselStyle;
};

function ArrowButton({
  direction,
  onClick,
}: {
  direction: "prev" | "next";
  onClick: () => void;
}) {
  const prev = direction === "prev";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={prev ? "Foto anterior" : "Foto siguiente"}
      className={`absolute top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-lg text-white backdrop-blur transition-colors hover:bg-black/65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
        prev ? "left-2" : "right-2"
      }`}
    >
      {prev ? "‹" : "›"}
    </button>
  );
}

function Dots({
  count,
  active,
  onSelect,
}: {
  count: number;
  active: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 gap-1.5">
      {Array.from({ length: count }, (_, i) => (
        <button
          key={`dot-${i}`}
          type="button"
          onClick={() => onSelect(i)}
          aria-label={`Ir a la foto ${i + 1}`}
          aria-current={i === active ? "true" : undefined}
          className={`h-2.5 w-2.5 rounded-full transition-colors ${
            i === active ? "bg-white" : "bg-white/45 hover:bg-white/75"
          }`}
        />
      ))}
    </div>
  );
}

function LiveLabel({ images, active }: { images: CarouselImage[]; active: number }) {
  return (
    <p className="sr-only" aria-live="polite">
      {`Foto ${active + 1} de ${images.length}: ${images[active]?.alt ?? "sin descripción"}`}
    </p>
  );
}

/**
 * Carrusel manual del sitio público. No usa autoplay: el visitante decide
 * cuándo avanzar. Las imágenes pueden ser JPG, PNG, WebP o GIF animado.
 */
export function SiteCarousel({ images, variant = "fade" }: SiteCarouselProps) {
  const [index, setIndex] = useState(0);

  if (images.length === 0) return null;

  const active = Math.min(index, images.length - 1);

  function move(delta: number) {
    setIndex((i) => (i + delta + images.length) % images.length);
  }

  if (variant === "slide") {
    return (
      <div
        className="relative h-full w-full overflow-hidden rounded-xl bg-stone-900"
        role="region"
        aria-roledescription="carrusel"
        aria-label="Galería de fotos"
        data-carousel-variant="slide"
      >
        <div
          className="flex h-full transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${active * 100}%)` }}
        >
          {images.map((image, i) => (
            <div key={`${image.url}-${i}`} className="relative h-full w-full shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.url}
                alt={image.alt ?? ""}
                className="absolute inset-0 h-full w-full object-cover"
                loading={i === 0 ? "eager" : "lazy"}
                decoding="async"
                draggable={false}
              />
            </div>
          ))}
        </div>
        {images.length > 1 && (
          <>
            <ArrowButton direction="prev" onClick={() => move(-1)} />
            <ArrowButton direction="next" onClick={() => move(1)} />
            <Dots count={images.length} active={active} onSelect={setIndex} />
          </>
        )}
        <LiveLabel images={images} active={active} />
      </div>
    );
  }

  if (variant === "thumbnails") {
    return (
      <div
        className="relative flex h-full w-full flex-col overflow-hidden rounded-xl bg-stone-900"
        role="region"
        aria-roledescription="carrusel"
        aria-label="Galería de fotos"
        data-carousel-variant="thumbnails"
      >
        <div className="relative min-h-0 flex-1">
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
              <ArrowButton direction="prev" onClick={() => move(-1)} />
              <ArrowButton direction="next" onClick={() => move(1)} />
            </>
          )}
        </div>

        {images.length > 1 && (
          <div className="flex shrink-0 gap-1 overflow-x-auto bg-black/55 p-1.5">
            {images.map((image, i) => (
              <button
                key={`thumb-${image.url}-${i}`}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Ir a la foto ${i + 1}`}
                aria-current={i === active ? "true" : undefined}
                className={`relative h-9 w-12 shrink-0 overflow-hidden rounded transition-all ${
                  i === active ? "ring-2 ring-white" : "opacity-60 hover:opacity-100"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                />
              </button>
            ))}
          </div>
        )}
        <LiveLabel images={images} active={active} />
      </div>
    );
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-xl bg-stone-900"
      role="region"
      aria-roledescription="carrusel"
      aria-label="Galería de fotos"
      data-carousel-variant="fade"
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
          <ArrowButton direction="prev" onClick={() => move(-1)} />
          <ArrowButton direction="next" onClick={() => move(1)} />
          <Dots count={images.length} active={active} onSelect={setIndex} />
        </>
      )}
      <LiveLabel images={images} active={active} />
    </div>
  );
}
