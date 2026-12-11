"use client";

import { useEffect, useState } from "react";

/** Alterna la pantalla completa del navegador para la vista de venta. */
export function FullscreenButton() {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    function onChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  async function toggle() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Sin soporte o sin permiso: la vista sigue funcionando en ventana.
    }
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      className="rounded-lg bg-brand-800 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
    >
      {isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
    </button>
  );
}
