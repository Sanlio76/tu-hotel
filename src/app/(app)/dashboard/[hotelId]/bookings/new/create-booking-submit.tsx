"use client";

import { useEffect, useRef, useState } from "react";

import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { formatMoney } from "@/lib/format";
import { isPaymentMethod, paymentMethodLabel } from "@/lib/payment-methods";

type PaymentDraft = { mode: string; amountPesos: string; method: string };

const buttonClass =
  "flex min-h-[var(--res-primary-h,56px)] w-full items-center justify-center rounded-[var(--res-radius-btn-lg,16px)] bg-[var(--res-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2";

/**
 * Botón «Crear reserva» (M12): si el bloque «Registrar pago ahora» tiene un
 * pago elegido (seña o total), pide confirmación con el importe y el método
 * antes de guardar (ConfirmSubmit); sin pago, envía directo como siempre.
 * Lee los campos del propio formulario al momento del clic.
 */
export function CreateBookingSubmit() {
  const [draft, setDraft] = useState<PaymentDraft>({
    mode: "none",
    amountPesos: "",
    method: "cash",
  });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = rootRef.current?.closest("form");
    if (!form) return;
    const read = () => {
      const data = new FormData(form);
      setDraft({
        mode: String(data.get("paymentMode") ?? "none"),
        amountPesos: String(data.get("paymentAmountPesos") ?? ""),
        method: String(data.get("paymentMethod") ?? "cash"),
      });
    };
    const timer = setTimeout(read, 0);
    form.addEventListener("input", read);
    form.addEventListener("change", read);
    return () => {
      clearTimeout(timer);
      form.removeEventListener("input", read);
      form.removeEventListener("change", read);
    };
  }, []);

  const hasPayment = draft.mode === "deposit" || draft.mode === "full";
  const amountCents = Math.round((Number(draft.amountPesos) || 0) * 100);
  const method = isPaymentMethod(draft.method) ? draft.method : "cash";

  return (
    <div ref={rootRef}>
      {hasPayment ? (
        <ConfirmSubmit
          label="Crear reserva"
          question={
            amountCents > 0
              ? `¿Crear la reserva y registrar un pago de ${formatMoney(amountCents)} por ${paymentMethodLabel(method)}?`
              : "¿Crear la reserva y registrar el pago indicado?"
          }
          confirmLabel="Sí, crear y registrar el pago"
          look="button"
        />
      ) : (
        <button type="submit" className={buttonClass}>
          Crear reserva
        </button>
      )}
    </div>
  );
}
