"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 60_000;
const CHECK_MS = 5_000;

/** Hay algo a medio hacer que un refresco podría pisar. */
function isBusy(): boolean {
  if (document.visibilityState !== "visible") return true;
  if (Object.keys(document.body.dataset).some((k) => k.startsWith("calBusy"))) {
    return true;
  }
  const el = document.activeElement as HTMLElement | null;
  if (
    el &&
    (el.tagName === "INPUT" ||
      el.tagName === "TEXTAREA" ||
      el.tagName === "SELECT" ||
      el.isContentEditable)
  ) {
    return true;
  }
  return document.querySelector("details[open]") !== null;
}

/**
 * Refresco de datos del Calendario a pantalla completa (D-200, H27): cada
 * minuto, solo con la pestaña visible, vuelve a pedir los datos del servidor
 * sin recargar la página y nunca durante un arrastre, un panel o un campo en
 * uso (en ese caso espera y prueba de nuevo a los pocos segundos).
 */
export function AutoRefresh() {
  const router = useRouter();
  const lastAt = useRef(0);
  const [stamp, setStamp] = useState<string | null>(null);

  useEffect(() => {
    lastAt.current = Date.now();
    function tick() {
      if (Date.now() - lastAt.current < INTERVAL_MS) return;
      if (isBusy()) return;
      lastAt.current = Date.now();
      router.refresh();
      setStamp(
        new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
      );
    }
    const timer = setInterval(tick, CHECK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router]);

  return (
    <p className="text-xs text-stone-500" aria-live="polite">
      Se actualiza sola cada minuto{stamp ? ` · última ${stamp}` : ""}
    </p>
  );
}
