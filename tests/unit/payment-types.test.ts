import { describe, expect, it } from "vitest";

import { isPaymentType, PAYMENT_TYPES, paymentTypeLabel } from "@/lib/payment-types";

describe("etiquetas de tipos de pago (M13)", () => {
  it("incluye reversal y lo muestra como «Anulación»", () => {
    expect(PAYMENT_TYPES).toContain("reversal");
    expect(isPaymentType("reversal")).toBe(true);
    expect(paymentTypeLabel("reversal")).toBe("Anulación");
  });

  it("etiqueta los tipos históricos", () => {
    expect(paymentTypeLabel("deposit")).toBe("Seña");
    expect(paymentTypeLabel("partial")).toBe("Parcial");
    expect(paymentTypeLabel("full")).toBe("Total");
    expect(paymentTypeLabel("desconocido")).toBe("desconocido");
    expect(isPaymentType("refund")).toBe(false);
  });
});
