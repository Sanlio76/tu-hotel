import { describe, expect, it } from "vitest";

import { chargeRequestLabel, parseChargeRequest } from "@/lib/charge-request";

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

describe("parseChargeRequest (D-189)", () => {
  it("exige quién pidió y canal válidos", () => {
    expect(parseChargeRequest(form({}))).toBeNull();
    expect(parseChargeRequest(form({ requestedBy: "titular" }))).toBeNull();
    expect(parseChargeRequest(form({ requestedBy: "jefe", requestChannel: "whatsapp" }))).toBeNull();
    expect(parseChargeRequest(form({ requestedBy: "menor", requestChannel: "paloma" }))).toBeNull();
  });

  it("devuelve los valores y recorta la nota", () => {
    expect(
      parseChargeRequest(form({ requestedBy: "acompanante", requestChannel: "telefono_habitacion", requestNote: "  " })),
    ).toEqual({ requestedBy: "acompanante", channel: "telefono_habitacion", note: null });
    const long = parseChargeRequest(form({ requestedBy: "titular", requestChannel: "mostrador", requestNote: "x".repeat(300) }));
    expect(long?.note).toHaveLength(200);
  });

  it("arma la etiqueta para la cuenta", () => {
    expect(chargeRequestLabel("menor", "whatsapp")).toBe("Menor · WhatsApp");
    expect(chargeRequestLabel(null, null)).toBeNull();
  });
});
