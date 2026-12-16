"use client";

import { useState } from "react";

import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { formatDateEsAr } from "@/lib/date-format";
import { formatMoney } from "@/lib/format";
import { paymentMethodLabel } from "@/lib/payment-methods";

import { voidAccountPayment } from "./account-actions";

/**
 * Botón «Anular» de un pago en la cuenta de la reserva (M13). Abre un
 * diálogo con el importe, método y fecha del pago, motivo obligatorio y
 * confirmación (ConfirmSubmit). Solo se renderiza con `payments.authorize`.
 */
export function VoidPaymentControl({
  hotelId,
  bookingId,
  paymentId,
  amountCents,
  method,
  createdAt,
}: {
  hotelId: string;
  bookingId: string;
  paymentId: string;
  amountCents: number;
  method: string;
  createdAt: string;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-medium text-red-700 hover:underline"
      >
        Anular
      </button>
    );
  }

  return (
    <form
      action={voidAccountPayment}
      className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3"
    >
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="paymentId" value={paymentId} />
      <p className="text-sm text-red-900">
        Anular pago de {formatMoney(amountCents)} por {paymentMethodLabel(method)} del{" "}
        {formatDateEsAr(createdAt.slice(0, 10))}.
      </p>
      <input
        name="reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Motivo de la anulación"
        required
        minLength={3}
        maxLength={200}
        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-red-700"
      />
      <p className="text-xs text-stone-500">No incluyas datos personales del huésped.</p>
      <div className="flex flex-wrap items-center gap-2">
        <ConfirmSubmit
          label="Anular pago"
          question={`¿Anular este pago de ${formatMoney(amountCents)}? El importe vuelve al saldo y la anulación queda auditada.`}
          confirmLabel="Sí, anular pago"
          look="button"
        />
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm hover:bg-stone-100"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
