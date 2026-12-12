"use client";

import { useEffect } from "react";

import { type AgendaStatKind, trackAgendaAction } from "@/lib/agenda/track-client";

/**
 * Cuenta una vista o apertura de la agenda desde el navegador, una vez por
 * montaje. Antes la página sumaba en el servidor en cada carga (también robots
 * y recargas); ahora pasa por el endpoint con límite y deduplicación (0103).
 */
export function AgendaStatTracker({
  eventIds,
  hotelSlug,
  kind,
}: {
  eventIds: string[];
  hotelSlug: string;
  kind: Extract<AgendaStatKind, "views" | "detail_opens">;
}) {
  const key = eventIds.join(",");

  useEffect(() => {
    if (!key) return;
    void trackAgendaAction(key.split(","), hotelSlug, kind);
  }, [key, hotelSlug, kind]);

  return null;
}
