/** Quién pidió un consumo cargado a la habitación y por qué canal (D-189, 0111). */

export const CHARGE_REQUESTERS = [
  { value: "titular", label: "Titular" },
  { value: "acompanante", label: "Acompañante" },
  { value: "menor", label: "Menor" },
  { value: "otro", label: "Otra persona" },
] as const;

export const CHARGE_CHANNELS = [
  { value: "mostrador", label: "En persona" },
  { value: "telefono_habitacion", label: "Teléfono de la habitación" },
  { value: "telefono_huesped", label: "Teléfono del huésped" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "otro", label: "Otro" },
] as const;

export type ChargeRequester = (typeof CHARGE_REQUESTERS)[number]["value"];
export type ChargeChannel = (typeof CHARGE_CHANNELS)[number]["value"];

export type ChargeRequest = {
  requestedBy: ChargeRequester;
  channel: ChargeChannel;
  note: string | null;
};

/** Lee y valida los tres campos del formulario; null si falta quién o canal. */
export function parseChargeRequest(formData: FormData): ChargeRequest | null {
  const requestedBy = String(formData.get("requestedBy") ?? "");
  const channel = String(formData.get("requestChannel") ?? "");
  const note = String(formData.get("requestNote") ?? "").trim().slice(0, 200);
  const by = CHARGE_REQUESTERS.find((r) => r.value === requestedBy);
  const ch = CHARGE_CHANNELS.find((c) => c.value === channel);
  if (!by || !ch) return null;
  return { requestedBy: by.value, channel: ch.value, note: note || null };
}

export function chargeRequestLabel(requestedBy: string | null, channel: string | null): string | null {
  const by = CHARGE_REQUESTERS.find((r) => r.value === requestedBy)?.label;
  const ch = CHARGE_CHANNELS.find((c) => c.value === channel)?.label;
  if (!by && !ch) return null;
  return [by, ch].filter(Boolean).join(" · ");
}
