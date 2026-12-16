"use client";

import { useState } from "react";

import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { formatMoney } from "@/lib/format";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/payment-methods";

import { registerAccountPayment } from "./account-actions";

/**
 * Formulario «Registrar pago» de la cuenta de la reserva (M12). El botón
 * «Total pendiente» precarga el saldo; antes de guardar pide confirmación
 * con el importe y el método (ConfirmSubmit). El importe y el método se
 * validan en el servidor y en la base (importe > 0 y no mayor al saldo).
 */
export function RegisterPaymentForm({
  hotelId,
  bookingId,
  balanceCents,
}: {
  hotelId: string;
  bookingId: string;
  balanceCents: number;
}) {
  const [amountPesos, setAmountPesos] = useState("");
  const [method, setMethod] = useState("cash");
  const amountCents = Math.round((Number(amountPesos) || 0) * 100);

  return (
    <form action={registerAccountPayment} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <label className="text-xs text-stone-600">
        Importe ($)
        <input
          name="amountPesos"
          type="number"
          min="0.01"
          step="0.01"
          required
          value={amountPesos}
          onChange={(e) => setAmountPesos(e.target.value)}
          placeholder="0,00"
          className="mt-1 block w-36 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
        />
      </label>
      <label className="text-xs text-stone-600">
        Método de pago
        <select
          name="method"
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="mt-1 block w-40 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
        >
          {PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => setAmountPesos((balanceCents / 100).toFixed(2))}
        className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-3 text-sm font-medium hover:bg-stone-100"
      >
        Total pendiente ({formatMoney(balanceCents)})
      </button>
      <ConfirmSubmit
        label="Registrar pago"
        question={
          amountCents > 0
            ? `¿Registrar un pago de ${formatMoney(amountCents)} por ${paymentMethodLabel(method)}?`
            : "Completá el importe para registrar el pago."
        }
        confirmLabel="Sí, registrar pago"
        look="button"
      />
    </form>
  );
}
