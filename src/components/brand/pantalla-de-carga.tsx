"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { CARGA } from "./carga.config";
import { isHotelPublicPage } from "./public-site";

/**
 * Logo animado mientras llega una página (Paquete 21). Lo usan los `loading.tsx`.
 *
 * - No aparece si la página llega antes de `retrasoMs` (evita el parpadeo).
 * - Si aparece, la entrada se reproduce completa y el logo queda quieto hasta que llega el
 *   contenido. El contenido nunca espera a la animación: cuando llega, reemplaza a esta pantalla.
 * - Con «reducir movimiento», solo el logo quieto.
 *
 * La animación no se repite, y el navegador guarda la imagen ya reproducida. Para que la entrada
 * arranque de cero cada vez, se usa una copia en memoria con una dirección nueva (sin volver a
 * descargarla). Si la copia todavía no está, se usa el archivo directo.
 */
let entradaBlob: Promise<Blob | null> | null = null;

function cargarEntrada(): Promise<Blob | null> {
  entradaBlob ??= fetch(CARGA.entrada)
    .then((res) => (res.ok ? res.blob() : null))
    .catch(() => null);
  return entradaBlob;
}

export function PantallaDeCarga({ className = "" }: { className?: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    const blob = cargarEntrada();
    const timer = window.setTimeout(() => {
      void Promise.race([
        blob,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 50)),
      ]).then((ready) => {
        if (cancelled) return;
        url = ready ? URL.createObjectURL(ready) : null;
        setSrc(url ?? CARGA.entrada);
      });
    }, CARGA.retrasoMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  return (
    <div
      role="status"
      aria-label="Cargando"
      className={`flex min-h-[50vh] w-full items-center justify-center ${className}`}
    >
      {src ? (
        <picture>
          <source srcSet={CARGA.quieto} media="(prefers-reduced-motion: reduce)" />
          {/* <img> común: la animación se muestra tal cual, sin pasar por next/image. */}
          <img
            src={src}
            alt=""
            width={CARGA.tamanoPx}
            height={CARGA.tamanoPx}
            decoding="async"
            data-testid="pantalla-de-carga"
          />
        </picture>
      ) : null}
    </div>
  );
}

/**
 * Precarga la entrada desde el primer render (se pone una vez en el layout raíz), así el logo
 * aparece al instante cuando hace falta.
 */
export function PrecargaDeCarga() {
  const pathname = usePathname() ?? "";
  useEffect(() => {
    // En las páginas públicas del hotel el logo ni se precarga.
    if (isHotelPublicPage(pathname, window.location.hostname)) return;
    void cargarEntrada();
  }, [pathname]);
  return null;
}
