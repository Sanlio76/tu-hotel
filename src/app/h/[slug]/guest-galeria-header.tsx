"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import type { Lang } from "@/lib/translations";

import { LanguageSwitcher } from "./language-switcher";
import "./guest-galeria.css";

const STEP_BY_SCREEN: Record<string, number> = {
  elegir: 1,
  datos: 2,
  pago: 3,
  confirmacion: 4,
};

/**
 * Encabezado oscuro de las pantallas del huésped con estilo Galería:
 * nombre del hotel, idioma y la barra de 4 pasos según la sección visible
 * (solo presentación: lee `data-guest-screen` de las partes ya renderizadas
 * y los parámetros de la URL; no cambia ninguna lógica de reserva).
 * En Mi estadía la barra va sin pasos activos, como en la lámina.
 */
export function GuestGaleriaHeader({
  hotelName,
  lang,
  homeHref,
  guestArea,
  hideLanguageSwitcher = false,
}: {
  hotelName: string;
  lang: Lang;
  homeHref: string;
  /** Solo vista previa del editor: fuerza el modo sin barra de pasos (Mi estadía) sin depender de la ruta. */
  guestArea?: boolean;
  /** Solo vista previa del editor: el idioma se cambia desde el marco, sin tocar la cookie. */
  hideLanguageSwitcher?: boolean;
}) {
  const pathname = usePathname() ?? "";
  const segments = pathname.split("/").filter(Boolean);
  const segment = segments[0] === "h" ? segments[2] : segments[0];
  const isGuestArea = guestArea ?? (segment === "mi-estadia" || segment === "checkin");
  const [step, setStep] = useState(() => (isGuestArea ? 0 : 1));

  useEffect(() => {
    if (isGuestArea) return;
    const raf = requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.has("code")) setStep(4);
      else if (params.has("category")) setStep(2);
    });
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const screen = (entry.target as HTMLElement).dataset.guestScreen;
          const next = screen ? STEP_BY_SCREEN[screen] : undefined;
          // El paso nunca retrocede: la URL ya puede traer un paso avanzado
          // (categoría/datos, código/confirmación) y eso es el piso.
          if (next) setStep((prev) => Math.max(prev, next));
        }
      },
      { rootMargin: "-30% 0px -40% 0px", threshold: 0 },
    );
    // La navegación suave cambia el DOM de la página sin remontar el layout:
    // se re-observan los nodos nuevos cada vez que el árbol cambia.
    let observed = new Set<Element>();
    const syncObserved = () => {
      const els = document.querySelectorAll<HTMLElement>("[data-guest-screen]");
      const next = new Set<Element>(els);
      observed.forEach((el) => {
        if (!next.has(el)) observer.unobserve(el);
      });
      els.forEach((el) => {
        if (!observed.has(el)) observer.observe(el);
      });
      observed = next;
    };
    syncObserved();
    const mutation = new MutationObserver(() => {
      requestAnimationFrame(syncObserved);
    });
    mutation.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      mutation.disconnect();
      observer.disconnect();
    };
  }, [isGuestArea, pathname]);

  return (
    <header className="guest-galeria-header sticky top-0 z-10">
      <div className="mx-auto w-full max-w-6xl px-4 pt-3.5 pb-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <Link href={homeHref} className="text-base font-bold tracking-tight text-white">
            {hotelName}
          </Link>
          {!hideLanguageSwitcher && <LanguageSwitcher lang={lang} tone="light" />}
        </div>
        {!isGuestArea && (
          <div className="guest-galeria-steps mt-2.5" aria-hidden="true">
            {[1, 2, 3, 4].map((i) => (
              <span key={i} data-active={step >= i || undefined} />
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
