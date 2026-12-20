/**
 * Clasificación de reservas en las pestañas de Recepción (pura, sin DB ni
 * fechas de hoy: el llamador pasa el «hoy» del hotel ya resuelto en su zona
 * horaria, p. ej. `hotelToday(hotel.timezone)`).
 *
 * Reglas (cada reserva cae en una sola lista o en ninguna):
 * - `arrivals`: confirmadas con ingreso <= hoy (atrasadas incluidas).
 * - `arrivingSoon`: confirmadas con ingreso = mañana.
 * - `departures`: en casa con salida <= hoy (vencidas incluidas).
 * - `inHouse`: en casa con salida posterior a hoy (incluye anticipados con
 *   ingreso > hoy; las vencidas van a Salidas y no se duplican acá).
 */

export type ReceptionListKey = "arrivals" | "departures" | "inHouse" | "arrivingSoon";

export type ReceptionClassifiable = {
  status: string;
  check_in: string;
  check_out: string;
};

/** Mañana en formato YYYY-MM-DD a partir de una fecha YYYY-MM-DD. */
export function nextDateString(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
}

/** Días completos entre dos fechas YYYY-MM-DD (`to` − `from`). Inválida → 0. */
export function daysBetweenDates(fromIso: string, toIso: string): number {
  const parse = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    if (!y || !m || !d) return NaN;
    return Date.UTC(y, m - 1, d);
  };
  const diff = parse(toIso) - parse(fromIso);
  return Number.isFinite(diff) ? Math.round(diff / 86_400_000) : 0;
}

export function classifyReceptionBooking(
  booking: ReceptionClassifiable,
  today: string,
): ReceptionListKey | null {
  if (booking.status === "confirmed") {
    if (booking.check_in <= today) return "arrivals";
    if (booking.check_in === nextDateString(today)) return "arrivingSoon";
    return null;
  }
  if (booking.status === "checked_in") {
    if (booking.check_out <= today) return "departures";
    return "inHouse";
  }
  return null;
}

function haceDias(days: number): string {
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
}

/**
 * Etiqueta ámbar para la tarjeta según su lista, o null:
 * - ingreso atrasado en Llegadas, salida vencida en Salidas (con días de
 *   diferencia contra hoy), ingreso anticipado en En casa.
 */
export function receptionListBadge(
  booking: ReceptionClassifiable,
  today: string,
): string | null {
  const list = classifyReceptionBooking(booking, today);
  if (list === "arrivals" && booking.check_in < today) {
    return `Ingreso atrasado · ${haceDias(daysBetweenDates(booking.check_in, today))}`;
  }
  if (list === "departures" && booking.check_out < today) {
    return `Salida vencida · ${haceDias(daysBetweenDates(booking.check_out, today))}`;
  }
  if (list === "inHouse" && booking.check_in > today) {
    return "Ingreso anticipado";
  }
  return null;
}
