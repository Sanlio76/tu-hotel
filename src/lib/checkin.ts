/**
 * Helpers puros del check-in web: cantidad de personas y lectura de los
 * campos del formulario. No dependen de Next ni de la base.
 */

export type DocumentType = "dni" | "passport" | "other";

export type CheckinGuestInput = {
  fullName: string;
  documentType: DocumentType | null;
  documentNumber: string | null;
};

export const DOCUMENT_TYPES: { value: DocumentType; label: string }[] = [
  { value: "dni", label: "DNI" },
  { value: "passport", label: "Pasaporte" },
  { value: "other", label: "Otro" },
];

/** Personas que declara la reserva (adultos + niños), entre 1 y 20. */
export function expectedGuests(adults: number, children = 0): number {
  const adultsN = Number.isFinite(adults) ? Math.trunc(adults) : 0;
  const childrenN = Number.isFinite(children) ? Math.trunc(children) : 0;
  return Math.min(20, Math.max(1, adultsN + childrenN));
}

function asDocumentType(value: string): DocumentType | null {
  const v = value.trim().toLowerCase();
  return v === "dni" || v === "passport" || v === "other" ? v : null;
}

function clean(value: string): string | null {
  const v = value.trim();
  return v === "" ? null : v;
}

/**
 * Lee los campos `guestName{n}`, `documentType{n}` y `documentNumber{n}` del
 * formulario y devuelve exactamente `count` filas.
 */
export function parseGuestFields(
  get: (name: string) => string,
  count: number,
): CheckinGuestInput[] {
  const total = Math.min(20, Math.max(1, Math.trunc(count) || 1));
  return Array.from({ length: total }, (_, i) => {
    const n = i + 1;
    return {
      fullName: get(`guestName${n}`).trim(),
      documentType: asDocumentType(get(`documentType${n}`)),
      documentNumber: clean(get(`documentNumber${n}`)),
    };
  });
}

/** URL del pase de check-in (QR) para una reserva. */
export function checkinPassPath(slug: string, token: string): string {
  return `/h/${slug}/checkin/${token}`;
}

/** URL que abre la recepción en la reserva indicada (destino del QR). */
export function receptionBookingPath(hotelId: string, code: string): string {
  return `/dashboard/${hotelId}/reception?code=${encodeURIComponent(code)}`;
}
