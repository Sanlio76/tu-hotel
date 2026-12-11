/**
 * "Hoy" según la zona horaria del hotel (hotels.timezone), no el UTC del
 * servidor. Devuelve YYYY-MM-DD en esa zona; si la zona es inválida, cae a UTC.
 */
export function hotelToday(
  timezone?: string | null,
  at: Date = new Date(),
): string {
  const tz = timezone?.trim() ? timezone.trim() : "UTC";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}
