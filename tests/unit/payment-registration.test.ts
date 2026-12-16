import { describe, expect, it } from "vitest";

import { isPaymentMethod, PAYMENT_METHODS, paymentMethodLabel } from "@/lib/payment-methods";
import {
  isPaymentMode,
  isValidPaymentAmountCents,
  pesosToCents,
} from "@/lib/payment-registration";

describe("registro de pagos (M12): validaciones puras", () => {
  it("pesosToCents redondea a centavos enteros", () => {
    expect(pesosToCents("100")).toBe(10000);
    expect(pesosToCents("99.99")).toBe(9999);
    expect(pesosToCents(12.345)).toBe(1235); // redondeo a entero de centavo
    expect(pesosToCents("")).toBe(0); // importe vacío → 0 centavos (inválido aguas abajo)
    expect(pesosToCents("abc")).toBeNaN();
  });

  it("isValidPaymentAmountCents acepta solo enteros mayores que 0", () => {
    expect(isValidPaymentAmountCents(10000)).toBe(true);
    expect(isValidPaymentAmountCents(1)).toBe(true);
    expect(isValidPaymentAmountCents(0)).toBe(false);
    expect(isValidPaymentAmountCents(-500)).toBe(false);
    expect(isValidPaymentAmountCents(10.5)).toBe(false);
    expect(isValidPaymentAmountCents(NaN)).toBe(false);
  });

  it("modos de pantalla válidos (ninguno/seña/total); el tipo lo calcula la base", () => {
    expect(isPaymentMode("none")).toBe(true);
    expect(isPaymentMode("deposit")).toBe(true);
    expect(isPaymentMode("full")).toBe(true);
    expect(isPaymentMode("partial")).toBe(false);
  });

  it("métodos de pago: misma lista que Recepción y label por valor", () => {
    expect(PAYMENT_METHODS.map((m) => m.value)).toEqual([
      "cash",
      "debit",
      "credit",
      "transfer",
      "qr",
      "other",
    ]);
    expect(isPaymentMethod("cash")).toBe(true);
    expect(isPaymentMethod("crypto")).toBe(false);
    expect(paymentMethodLabel("transfer")).toBe("Transferencia");
    expect(paymentMethodLabel("desconocido")).toBe("desconocido");
  });
});
