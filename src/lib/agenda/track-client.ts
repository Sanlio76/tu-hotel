"use client";

/**
 * Identificador anónimo de sesión (solo vive en sessionStorage de la
 * pestaña; no persistente ni vinculado a la persona) para deduplicar el
 * tracking de agenda: la misma acción no se cuenta dos veces seguidas.
 */
export function getAnonDeviceId(): string {
  try {
    const existing = sessionStorage.getItem("tuhotel-agenda-anon");
    if (existing) return existing;
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem("tuhotel-agenda-anon", id);
    return id;
  } catch {
    return "sin-sesion";
  }
}

export type AgendaStatKind =
  | "views"
  | "detail_opens"
  | "calendar_adds"
  | "shares"
  | "kiosk_views";

/**
 * Envía un contador al endpoint de tracking. Acepta un evento o un lote (la
 * lista de la agenda manda todos los eventos mostrados en una sola llamada).
 */
export async function trackAgendaAction(
  eventIds: string | string[],
  hotelSlug: string,
  kind: AgendaStatKind,
): Promise<void> {
  const ids = Array.isArray(eventIds) ? eventIds : [eventIds];
  if (ids.length === 0) return;
  try {
    await fetch("/api/agenda/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventIds: ids, hotelSlug, kind, deviceId: getAnonDeviceId() }),
      keepalive: true,
    });
  } catch {
    // El contador nunca debe romper la acción.
  }
}
