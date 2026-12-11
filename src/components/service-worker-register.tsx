"use client";

import { useEffect } from "react";

/** Registra el service worker (solo ámbito propio; no cachea datos del hotel). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Sin soporte o bloqueado: la app sigue funcionando sin PWA.
      });
    }
  }, []);

  return null;
}
