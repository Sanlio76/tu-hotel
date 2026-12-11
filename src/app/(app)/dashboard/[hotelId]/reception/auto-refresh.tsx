"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Refresca el servidor cada tanto para ver llegadas/check-ins nuevos sin
 * recargar a mano. No refresca con la pestaña oculta ni mientras se está
 * escribiendo en un campo (para no perder lo tipeado).
 */
export function AutoRefresh({ intervalMs = 15000 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      const active = document.activeElement;
      if (
        active &&
        /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)
      ) {
        return;
      }
      router.refresh();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [router, intervalMs]);

  return null;
}
