/** Etiquetas y constantes de agenda compartidas (portal, panel y público). */

export const AGENDA_EVENT_STATUSES = [
  "draft",
  "in_review",
  "approved_unpaid",
  "published",
  "rejected",
  "archived",
] as const;

export type AgendaEventStatus = (typeof AGENDA_EVENT_STATUSES)[number];

export const AGENDA_STATUS_LABEL: Record<string, string> = {
  draft: "Borrador",
  in_review: "En revisión",
  approved_unpaid: "Aprobado, pendiente de pago",
  published: "Publicado",
  rejected: "Rechazado",
  archived: "Archivado",
};

export function agendaStatusTone(
  status: string,
): "neutral" | "success" | "warning" | "danger" | "info" {
  switch (status) {
    case "published":
      return "success";
    case "in_review":
      return "warning";
    case "rejected":
      return "danger";
    case "approved_unpaid":
      return "info";
    default:
      return "neutral";
  }
}

export const AGENDA_CATEGORIES = [
  { value: "musica", label: "Música" },
  { value: "gastronomia", label: "Gastronomía" },
  { value: "deporte", label: "Deporte" },
  { value: "cultura", label: "Cultura" },
  { value: "familia", label: "Familia" },
  { value: "feria", label: "Feria" },
  { value: "otro", label: "Otro" },
] as const;

export function agendaCategoryLabel(value: string): string {
  return AGENDA_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export const AGENDA_KIOSK_LAYOUTS = [
  { value: "clasico", label: "Clásico (foto arriba, texto abajo)" },
  { value: "fondo_completo", label: "Fondo completo (texto sobre la imagen)" },
  { value: "centrado", label: "Centrado (texto al centro)" },
  { value: "inverso", label: "Inverso (texto arriba, foto abajo)" },
] as const;

export const AGENDA_KIOSK_DESCRIPTION_POSITIONS = [
  { value: "hidden", label: "Oculta (solo título, fecha y lugar)" },
  { value: "footer", label: "Al pie (debajo del lugar)" },
  { value: "overlay", label: "Sobre la imagen/fondo" },
] as const;

/** URL pública de una foto de agenda (bucket público `agenda`). */
export function agendaImageUrl(storagePath: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/storage/v1/object/public/agenda/${storagePath}`;
}

/** Formatea una fecha/hora de ocurrencia en la zona del hotel. */
export function formatOccurrence(
  startsAt: string,
  endsAt: string,
  timezone: string,
  locale: string,
): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const sameDay =
    start.toLocaleDateString(locale, { timeZone: timezone }) ===
    end.toLocaleDateString(locale, { timeZone: timezone });
  const datePart = start.toLocaleDateString(locale, {
    timeZone: timezone,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const timePart = start.toLocaleTimeString(locale, {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  if (sameDay) return `${datePart} · ${timePart}`;
  const endPart = end.toLocaleDateString(locale, {
    timeZone: timezone,
    day: "numeric",
    month: "short",
  });
  return `${datePart} → ${endPart}`;
}
