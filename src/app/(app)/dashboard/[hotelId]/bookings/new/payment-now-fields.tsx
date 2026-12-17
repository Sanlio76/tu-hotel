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
    <div ref={rootRef} className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-3">
      <p className="text-xs font-medium text-stone-700">Registrar pago ahora</p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["none", "Ninguno"],
            ["deposit", "Seña"],
            ["full", "Total"],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm has-checked:border-brand-800 has-checked:bg-brand-800 has-checked:text-white"
          >
            <input
              type="radio"
              name="paymentMode"
              value={value}
              checked={mode === value}
              onChange={() => choose(value)}
              className="accent-stone-900"
            />
            {label}
          </label>
        ))}
      </div>

      {mode !== "none" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-stone-600">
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
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-xs text-stone-600">
            Método de pago
            <select
              name="paymentMethod"
              defaultValue={initialMethod}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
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
