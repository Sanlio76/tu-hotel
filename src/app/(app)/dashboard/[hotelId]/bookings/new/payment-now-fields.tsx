"use client";

import { useEffect, useRef, useState } from "react";

import { PAYMENT_METHODS } from "@/lib/payment-methods";

const pesos = (cents: number) =>
  (cents / 100).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

/**
 * Bloque opcional «Registrar pago ahora» de Nueva reserva (M12): ninguno
 * (por defecto), seña o total. «Total» precarga el saldo que cotiza la base
 * (el total mostrado en «Total de la estadía»). Requiere payments.create;
 * la pantalla lo oculta si el usuario no lo tiene.
 */
export function PaymentNowFields({
  initialMode = "none",
  initialAmountPesos = "",
  initialMethod = "cash",
}: {
  initialMode?: "none" | "deposit" | "full";
  initialAmountPesos?: string;
  initialMethod?: string;
}) {
  const [mode, setMode] = useState<"none" | "deposit" | "full">(initialMode);
  const [amountPesos, setAmountPesos] = useState(initialAmountPesos);
  const [totalCents, setTotalCents] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  function readTotalCents(): number {
    const form = rootRef.current?.closest("form");
    if (!form) return 0;
    const el = form.elements.namedItem("newBookingTotalCents");
    const raw = el instanceof HTMLInputElement ? el.value : "";
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }

  // El total cotizado cambia con fechas/habitaciones: mantenerlo al día.
  useEffect(() => {
    const form = rootRef.current?.closest("form");
    if (!form) return;
    const update = () => setTotalCents(readTotalCents());
    update();
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    return () => {
      form.removeEventListener("input", update);
      form.removeEventListener("change", update);
    };
  }, []);

  function choose(next: "none" | "deposit" | "full") {
    setMode(next);
    if (next === "full") {
      const total = readTotalCents();
      setTotalCents(total);
      setAmountPesos(total > 0 ? (total / 100).toFixed(2) : "");
    } else if (next === "none") {
      setAmountPesos("");
    }
  }

  return (
    <div
      ref={rootRef}
      className="space-y-3 rounded-[var(--res-radius-card,18px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] p-4 shadow-sm"
    >
      <h3 className="text-base font-bold text-[var(--res-ink,#1C2624)]">Registrar pago ahora</h3>
      <div className="flex rounded-full border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] p-1">
        {(
          [
            ["none", "Ninguno"],
            ["deposit", "Seña"],
            ["full", "Total"],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className="relative flex min-h-[var(--res-control-h,44px)] flex-1 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-semibold text-[var(--res-muted,#5C6663)] has-checked:bg-[var(--res-accent-soft,#E7EFED)] has-checked:text-[var(--res-accent,#134E48)]"
          >
            <input
              type="radio"
              name="paymentMode"
              value={value}
              checked={mode === value}
              onChange={() => choose(value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            {label}
          </label>
        ))}
      </div>

      {mode !== "none" && (
        <div className="grid gap-3">
          <label className="text-sm font-medium text-stone-700">
            Importe ($)
            <input
              name="paymentAmountPesos"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amountPesos}
              onChange={(e) => setAmountPesos(e.target.value)}
              placeholder={mode === "full" ? "Total" : "Importe de la seña"}
              className="mt-1 block min-h-[var(--res-control-h,44px)] w-full rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
            />
          </label>
          <label className="text-sm font-medium text-stone-700">
            Método de pago
            <select
              name="paymentMethod"
              defaultValue={initialMethod}
              className="mt-1 block min-h-[var(--res-control-h,44px)] w-full rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          {mode === "full" && totalCents > 0 && (
            <p className="text-xs text-stone-500 sm:col-span-2">
              Total de la estadía: {pesos(totalCents)}. El tipo del pago (seña, parcial o
              total) lo calcula el sistema al guardar, según el saldo.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
