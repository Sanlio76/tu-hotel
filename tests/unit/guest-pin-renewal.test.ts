import { describe, expect, it } from "vitest";

import {
  GUEST_PIN_RENEWAL_LIMIT,
  GUEST_PIN_RENEWAL_LIMIT_TEXT,
  formatGuestPinLastRenewal,
  formatGuestPinRenewalBadge,
} from "@/lib/guest-pin-renewal";

const BA = "America/Argentina/Buenos_Aires";
// 2026-12-17T01:14:00Z = 22:14 del 16/12 en Buenos Aires (UTC-3).
const ISO = "2026-12-17T01:14:00.000Z";

describe("badge de renovación del PIN (M15)", () => {
  it("sin renovaciones no hay badge", () => {
    expect(formatGuestPinRenewalBadge(0, ISO, BA)).toBeNull();
    expect(formatGuestPinRenewalBadge(undefined, ISO, BA)).toBeNull();
    expect(formatGuestPinRenewalBadge(2, null, BA)).toBeNull();
    expect(formatGuestPinRenewalBadge(2, "no-es-fecha", BA)).toBeNull();
  });

  it("muestra hora del hotel y conteo sobre el tope", () => {
    expect(formatGuestPinRenewalBadge(2, ISO, BA)).toBe(
      "Código renovado por el huésped · 22:14 · 2 de 5",
    );
    expect(formatGuestPinRenewalBadge(5, ISO, BA)).toBe(
      "Código renovado por el huésped · 22:14 · 5 de 5",
    );
    expect(formatGuestPinRenewalBadge(1, ISO, "UTC")).toBe(
      "Código renovado por el huésped · 01:14 · 1 de 5",
    );
  });

  it("textos del límite exactos en ambos idiomas", () => {
    expect(GUEST_PIN_RENEWAL_LIMIT).toBe(5);
    expect(GUEST_PIN_RENEWAL_LIMIT_TEXT.es).toBe(
      "Llegaste al límite de renovaciones. Pedí un código nuevo en recepción.",
    );
    expect(GUEST_PIN_RENEWAL_LIMIT_TEXT.en).toBe(
      "You've reached the renewal limit. Ask reception for a new code.",
    );
  });
});

describe("última renovación en Mi Estadía", () => {
  it("mismo día en la zona del hotel: solo la hora", () => {
    const now = new Date("2026-12-17T15:00:00.000Z"); // 12:00 BA del 17/12
    const last = "2026-12-17T14:00:00.000Z"; // 11:00 BA del 17/12
    expect(formatGuestPinLastRenewal(last, BA, "es", now)).toBe("Última renovación: 11:00");
  });

  it("otro día: suma la fecha corta", () => {
    const now = new Date("2026-12-17T15:00:00.000Z");
    expect(formatGuestPinLastRenewal(ISO, BA, "es", now)).toBe("Última renovación: 22:14 · 16 dic");
  });

  it("inglés y null", () => {
    const now = new Date("2026-12-17T15:00:00.000Z");
    expect(formatGuestPinLastRenewal(ISO, BA, "en", now)).toBe("Last renewal: 22:14 · Dec 16");
    expect(formatGuestPinLastRenewal(null, BA, "es", now)).toBeNull();
    expect(formatGuestPinLastRenewal(undefined, BA, "es", now)).toBeNull();
  });
});
