"use client";

import { useRef } from "react";

/**
 * Galería de un tipo de habitación en la página de reserva (E.154): la foto del tipo y las de sus
 * habitaciones. En el celular se desliza de costado. En la computadora, las flechas pasan de foto.
 * Sin JavaScript, igual se puede desplazar.
 */
export function RoomGallery({
  name,
  photos,
  photoLabel,
  caption,
}: {
  name: string;
  photos: string[];
  photoLabel: string;
  caption: string;
}) {
  const list = useRef<HTMLUListElement>(null);
  const move = (direction: 1 | -1) => {
    const ul = list.current;
    if (!ul) return;
    const max = ul.scrollWidth - ul.clientWidth;
    let next = ul.scrollLeft + direction * ul.clientWidth;
    // Da la vuelta al llegar a una punta.
    if (next > max + 1) next = 0;
    if (next < -1) next = max;
    ul.scrollTo({ left: next, behavior: "smooth" });
  };
  const arrow =
    "absolute top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-lg text-stone-800 shadow hover:bg-white sm:inline-flex";

  return (
    <figure data-testid="category-gallery">
      <div className="relative">
        <ul
          ref={list}
          aria-label={`${photoLabel}: ${name}`}
          className="flex h-40 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        >
          {photos.map((src, i) => (
            <li key={src} className="relative h-full w-full shrink-0 snap-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`${name} · ${photoLabel} ${i + 1}/${photos.length}`}
                loading={i === 0 ? undefined : "lazy"}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">
                {i + 1}/{photos.length}
              </span>
            </li>
          ))}
        </ul>
        <button type="button" aria-label={`${photoLabel} ←`} onClick={() => move(-1)} className={`${arrow} left-2`}>
          ‹
        </button>
        <button type="button" aria-label={`${photoLabel} →`} onClick={() => move(1)} className={`${arrow} right-2`}>
          ›
        </button>
      </div>
      <figcaption className="px-4 pt-2 text-xs text-stone-500">{caption}</figcaption>
    </figure>
  );
}
