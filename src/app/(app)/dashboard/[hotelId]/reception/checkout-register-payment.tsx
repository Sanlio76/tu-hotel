"use client";

import { useActionState, useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/payment-methods";

import { registerPayment } from "./actions";

/**
 * «Registrar pago» de la pantalla propia de check-out (etapa 3): misma
 * acción y validación que la lista/la Cuenta (`registerPayment`), pero el
 * éxito vuelve a esta pantalla con aviso y el error queda en línea. Antes
 * de guardar, una hoja inferior confirma importe y método (lámina
 * 3-confirmar-pago); el botón «Total» precarga el saldo.
 */
export function CheckoutRegisterPayment({
  hotelId,
  bookingId,
  bookingCode,
  balanceCents,
}: {
  hotelId: string;
  bookingId: string;
  bookingCode: string;
  balanceCents: number;
}) {
  const [amountPesos, setAmountPesos] = useState("");
  const [method, setMethod] = useState("cash");
  const [open, setOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const amountCents = Math.round((Number(amountPesos) || 0) * 100);
  const [state, dispatch, isPending] = useActionState(
    async (_prev: { error: string | null }, formData: FormData): Promise<{ error: string | null }> => {
      const result = (await registerPayment(formData)) as { error?: string } | void;
      if (result?.error) setOpen(false);
      return { error: result?.error ?? null };
    },
    { error: null },
  );

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const inputClass =
    "mt-1 block min-h-[var(--rec-control-h,44px)] w-full rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--rec-ink,#1C2624)] outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

  function askConfirm() {
    setLocalError(null);
    if (amountCents <= 0) {
      setLocalError("Completá el importe para registrar el pago.");
      return;
    }
    setOpen(true);
  }

  return (
    <form action={dispatch}>
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="bookingCode" value={bookingCode} />
      <input type="hidden" name="returnTo" value={`checkout:${bookingId}`} />
      <div className="grid grid-cols-2 gap-2">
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
            aria-label="Importe ($)"
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium text-stone-700">
          Método
          <select
            name="method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            aria-label="Método de pago"
            className={inputClass}
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="accentOutline"
          size="touch"
          onClick={() => {
            setLocalError(null);
            setAmountPesos((balanceCents / 100).toFixed(2));
          }}
        >
          Total: {formatMoney(balanceCents)}
        </Button>
        <Button type="button" variant="accentOutline" size="touch" onClick={askConfirm}>
          Registrar pago
        </Button>
      </div>
      {localError ? (
        <div className="mt-3">
          <Alert tone="error">{localError}</Alert>
        </div>
      ) : null}
      {state.error ? (
        <div className="mt-3">
          <Alert tone="error">{state.error}</Alert>
        </div>
      ) : null}
      {open ? (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => setOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-black/40"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar registro de pago"
            className="absolute inset-x-0 bottom-0 rounded-t-[24px] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center shadow-xl"
          >
            <p className="text-sm text-stone-500">¿Registrar un pago de</p>
            <p className="rec-display mt-1 text-4xl font-extrabold text-[var(--rec-accent,#134E48)]">
              {formatMoney(amountCents)}
            </p>
            <p className="mt-1 text-sm text-stone-500">
              en {paymentMethodLabel(method).toLowerCase()}?
            </p>
            <div className="mt-5 space-y-2">
              <button
                type="submit"
                disabled={isPending}
                className="flex min-h-[var(--rec-primary-h,56px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {isPending ? "Registrando…" : "Sí, registrar pago"}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex min-h-[var(--rec-control-h,44px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] border border-[var(--rec-line,#E4E4DF)] bg-white text-base font-semibold text-[var(--rec-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </form>
  );
}
