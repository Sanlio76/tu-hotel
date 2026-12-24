"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CARGA } from "./carga.config";
import { isHotelPublicPage } from "./public-site";

/**
 * Barra fina arriba al tocar un enlace (Paquete 21): se nota que «ya apretaste» mientras llega la
 * página. Aparece al hacer clic en un enlace interno que cambia de página y se va cuando cambia la
 * dirección (o, por las dudas, a los `barraMaxMs`). No retrasa nada: solo se dibuja encima.
 */
export function BarraDeNavegacion() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const here = `${pathname}?${searchParams.toString()}`;
  // Dirección desde la que se tocó el enlace; mientras siga siendo la actual, está cargando.
  const [startedFrom, setStartedFrom] = useState<string | null>(null);
  const [hotelColor, setHotelColor] = useState<string | null>(null);

  // En el sitio público del hotel la barra usa su color principal (el layout
  // del hotel lo define como `--site-primary` en su contenedor).
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (!isHotelPublicPage(pathname, window.location.hostname)) {
        setHotelColor(null);
        return;
      }
      const el = [...document.querySelectorAll<HTMLElement>("[style]")].find((n) =>
        n.style.getPropertyValue("--site-primary"),
      );
      setHotelColor(el?.style.getPropertyValue("--site-primary").trim() || null);
    });
    return () => cancelAnimationFrame(raf);
  }, [pathname]);
  const state = startedFrom === null ? "idle" : startedFrom === here ? "loading" : "done";
  const safety = useRef<number | null>(null);

  // Llegó la página nueva: la barra se completa, se desvanece y se va.
  useEffect(() => {
    if (state !== "done") return;
    const timer = window.setTimeout(() => setStartedFrom(null), 250);
    return () => window.clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target && link.target !== "_self") return;
      if (link.hasAttribute("download")) return;
      const next = new URL(link.href, window.location.href);
      if (next.origin !== window.location.origin) return;
      // Misma página (o solo cambia el #): no hay nada que esperar.
      if (next.pathname === window.location.pathname && next.search === window.location.search) return;
      setStartedFrom(`${window.location.pathname}?${new URLSearchParams(window.location.search).toString()}`);
      if (safety.current) window.clearTimeout(safety.current);
      safety.current = window.setTimeout(() => setStartedFrom(null), CARGA.barraMaxMs);
    }
    // En la fase de captura: `<Link>` de Next cancela el clic (navega por su cuenta) antes de que
    // llegue a `document` en la fase de burbuja.
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      if (safety.current) window.clearTimeout(safety.current);
    };
  }, []);

  if (state === "idle") return null;
  return (
    <div
      aria-hidden="true"
      data-testid="barra-de-navegacion"
      data-state={state}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]"
    >
      <div
        style={hotelColor ? { backgroundColor: hotelColor } : undefined}
        className={`h-full bg-brand-500 ${
          state === "loading" ? "barra-carga-avanza" : "w-full opacity-0 transition-opacity duration-200"
        }`}
      />
    </div>
  );
}
