/**
 * Disponibilidad de habitaciones para un rango de fechas (Nueva reserva).
 * Función pura: mismas reglas que create_booking en la base — una habitación
 * no está libre si tiene una reserva pendiente o confirmada que se superpone,
 * o un bloqueo propio o de todo el hotel. Las fechas son ISO (AAAA-MM-DD) y
 * los rangos son semiabiertos [ingreso, salida).
 */

export type BookedLine = {
  roomId: string;
  checkIn: string;
  checkOut: string;
  /** Código de la reserva (solo si quien consulta puede ver reservas). */
  bookingCode?: string | null;
};

export type RoomBlockLine = {
  /** null = bloqueo de todo el hotel. */
  roomId: string | null;
  checkIn: string;
  checkOut: string;
  /** Motivo del bloqueo (solo si quien consulta puede ver habitaciones). */
  reason?: string | null;
};

export type RoomUnavailability = { kind: "booked" | "blocked"; label: string };

/** Una habitación candidata a la asignación automática (M8), ya cotizada. */
export type AutoAssignCandidate = {
  roomId: string;
  code: string;
  sortOrder: number;
  /** Total cotizado para la estadía; null = sin precio para esas personas. */
  totalCents: number | null;
  unavailable?: boolean;
};

/**
 * La habitación libre más barata del tipo: menor total cotizado, y a igual
 * precio la primera en el orden manual (`sortOrder`, luego código). Las sin
 * precio cotizable no pueden asignarse; sin candidatas válidas, null.
 */
export function pickCheapestFreeRoom<T extends AutoAssignCandidate>(candidates: T[]): T | null {
  const quotable = candidates.filter((c) => !c.unavailable && c.totalCents !== null);
  if (quotable.length === 0) return null;
  return quotable.reduce((best, c) => {
    if (best === null) return c;
    if (c.totalCents! < best.totalCents!) return c;
    if (c.totalCents! > best.totalCents!) return best;
    if (c.sortOrder !== best.sortOrder) return c.sortOrder < best.sortOrder ? c : best;
    return c.code < best.code ? c : best;
  }, null as T | null);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** ¿Es un rango válido (ingreso anterior a salida, formato AAAA-MM-DD)? */
export function isValidStayRange(checkIn: string, checkOut: string): boolean {
  return ISO_DATE.test(checkIn) && ISO_DATE.test(checkOut) && checkIn < checkOut;
}

function overlaps(aIn: string, aOut: string, bIn: string, bOut: string): boolean {
  return aIn < bOut && aOut > bIn;
}

/**
 * Habitaciones no disponibles en [checkIn, checkOut), con el motivo visible.
 * Si una habitación está bloqueada y además reservada, se informa el bloqueo
 * (es lo primero que rechaza la base).
 */
export function unavailableRooms(
  roomIds: string[],
  checkIn: string,
  checkOut: string,
  booked: BookedLine[],
  blocks: RoomBlockLine[],
): Map<string, RoomUnavailability> {
  const result = new Map<string, RoomUnavailability>();
  if (!isValidStayRange(checkIn, checkOut)) return result;
  const ids = new Set(roomIds);

  for (const block of blocks) {
    if (!overlaps(checkIn, checkOut, block.checkIn, block.checkOut)) continue;
    const reason = block.reason?.trim();
    const label = block.roomId === null
      ? `Bloqueo de todo el hotel${reason ? ` · ${reason}` : ""}`
      : `Bloqueada${reason ? ` · ${reason}` : ""}`;
    const targets = block.roomId === null ? [...ids] : ids.has(block.roomId) ? [block.roomId] : [];
    for (const id of targets) {
      if (!result.has(id)) result.set(id, { kind: "blocked", label });
    }
  }

  for (const line of booked) {
    if (!ids.has(line.roomId) || result.has(line.roomId)) continue;
    if (!overlaps(checkIn, checkOut, line.checkIn, line.checkOut)) continue;
    const code = line.bookingCode?.trim();
    result.set(line.roomId, { kind: "booked", label: `Ocupada${code ? ` · ${code}` : ""}` });
  }

  return result;
}
