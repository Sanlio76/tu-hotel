"use client";

import { useActionState, useState } from "react";

import { buttonClass } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";

import { checkInAction, type CheckInState } from "./actions";

/**
 * Formulario de check-in de la tarjeta de Recepción (escritorio) con seña:
 * el error vuelve en línea (`useActionState`, patrón M16) conservando la
 * seña y el método tipeados; el éxito redirige como siempre.
 */
export function CheckInForm({
  hotelId,
  bookingId,
  bookingCode,
  canPay,
  tab,
  suggestedDepositCents,
  depositPercent,
  methods,
  formId,
  hideSubmit = false,
  returnTo,
}: {
  hotelId: string;
  bookingId: string;
  bookingCode: string;
  canPay: boolean;
  tab?: string;
  suggestedDepositCents?: number | null;
  depositPercent?: number | null;
  methods: Array<{ value: string; label: string }>;
  /** id para enviar desde un botón externo (pantalla propia de check-in). */
  formId?: string;
  hideSubmit?: boolean;
  returnTo?: string;
}) {
  const [state, dispatch, pending] = useActionState<CheckInState, FormData>(checkInAction, {
    error: null,
  });
  // Controlados: un input no controlado se resetea al completar la acción y
  // perdería lo tipeado justo cuando el error debe mostrarse (hallazgo E2E).
  const [amount, setAmount] = useState(() =>
    suggestedDepositCents ? (suggestedDepositCents / 100).toFixed(2) : "",
  );
  const [method, setMethod] = useState(methods[0]?.value ?? "cash");

  return (
    <form
      id={formId}
      action={dispatch}
      className={`${hideSubmit ? "" : "mt-3 "}flex flex-wrap items-end gap-2`}
    >
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="bookingCode" value={bookingCode} />
      {tab && <input type="hidden" name="tab" value={tab} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      {canPay && (
        <>
          <label className="text-xs text-stone-600">
            Seña ($)
            <input
              name="amountPesos"
              type="number"
              min="0"
              step="0.01"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-28 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
            />
            {suggestedDepositCents != null && depositPercent != null && (
              <span className="mt-1 block text-[11px] text-stone-500">
                Sugerido: {formatMoney(suggestedDepositCents)} ({depositPercent}%). Podés cambiarlo o
                dejarlo en 0.
              </span>
            )}
          </label>
          <select
            aria-label="Método de la seña"
            name="method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          >
            {methods.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </>
      )}
      {!hideSubmit && (
        <button type="submit" disabled={pending} className={buttonClass("primary", "sm")}>
          Check-in
        </button>
      )}
      {state.error && (
        <p
          role="alert"
          className="w-full basis-full rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {state.error}
        </p>
      )}
    </form>
  );
}
