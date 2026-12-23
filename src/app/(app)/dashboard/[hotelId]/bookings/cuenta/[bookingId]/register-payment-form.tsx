"use client";

import { useActionState, useState } from "react";

import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { buttonClass } from "@/components/ui/button";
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
  action = registerAccountPayment,
  bookingCode,
  tab,
}: {
  hotelId: string;
  bookingId: string;
  balanceCents: number;
  /** Acción de envío: por defecto la de la Cuenta; Recepción pasa la suya (misma validación, vuelta a Recepción). */
  action?: (formData: FormData) => Promise<{ error?: string } | void>;
  /** Código/pestaña de vuelta para acciones que redirigen a un listado (Recepción). */
  bookingCode?: string;
  tab?: string;
}) {
  const [amountPesos, setAmountPesos] = useState("");
  const [method, setMethod] = useState("cash");
  const amountCents = Math.round((Number(amountPesos) || 0) * 100);
  const [state, dispatch] = useActionState(
    async (_prev: { error: string | null }, formData: FormData) => {
      const result = await action(formData);
      return { error: result?.error ?? null };
    },
    { error: null },
  );

  return (
    <form action={dispatch} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      {bookingCode && <input type="hidden" name="bookingCode" value={bookingCode} />}
      {tab && <input type="hidden" name="tab" value={tab} />}
      <label className="text-sm font-medium text-stone-700">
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
          className="mt-1 block min-h-[var(--res-control-h,44px)] w-36 rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--res-ink,#1C2624)] transition-colors outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
        />
      </label>
      <label className="text-sm font-medium text-stone-700">
        Método de pago
        <select
          name="method"
          value={method}
          onChange={(e) => setMethod(e.target.value)}
          className="mt-1 block min-h-[var(--res-control-h,44px)] w-40 rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--res-ink,#1C2624)] transition-colors outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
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
        className={buttonClass("accentOutline", "touch")}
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
      {state.error && (
        <p role="alert" className="w-full text-sm font-medium text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
