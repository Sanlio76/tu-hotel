"use client";

import { useState } from "react";

import { inputClass } from "@/components/ui/field";
import { SearchSelect, type SearchSelectOption } from "@/components/ui/search-select";

export type RoomPriceModeValue = "type" | "rate" | "own";

/**
 * «Cuánto cobra por noche» de una habitación (Paquete 20): tres opciones
 * excluyentes que se traducen a los mismos campos de siempre de `updateRoom`
 * (`rateId`, `basePricePesos`, `extraGuestPesos`), sin cambiar la regla:
 *  - El precio de su tipo → sin tarifa propia y sin precio propio.
 *  - Otra tarifa → la tarifa elegida, sin precio propio.
 *  - Un precio propio → precio por noche y persona extra (gana sobre la tarifa).
 * Elegir tarifa pide editar habitaciones + ver tarifas; escribir un precio
 * pide editar tarifas (el servidor lo vuelve a verificar).
 */
export function RoomPriceMode({
  roomCode,
  initialMode,
  rateId,
  basePesos,
  extraPesos,
  rateOptions,
  typeRateText,
  canPickRate,
  canEditRates,
}: {
  roomCode: string;
  initialMode: RoomPriceModeValue;
  rateId: string | null;
  basePesos: string;
  extraPesos: string;
  rateOptions: SearchSelectOption[];
  /** «$ 100.000 por noche, tarifa Doble» (la del tipo), para la primera opción. */
  typeRateText: string;
  canPickRate: boolean;
  canEditRates: boolean;
}) {
  const [mode, setMode] = useState<RoomPriceModeValue>(initialMode);
  // Sin permiso para cambiar lo que tiene hoy, no se ofrece un cambio que el servidor no aplicaría.
  const locked = (initialMode === "rate" && !canPickRate) || (initialMode === "own" && !canEditRates);
  const typeDisabled = locked || (!canPickRate && Boolean(rateId));
  const radio = (value: RoomPriceModeValue, label: string, help: string, disabled: boolean) => (
    <label
      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--alo-radius-btn-lg,16px)] border px-4 py-3 text-sm ${
        mode === value
          ? "border-[var(--alo-accent,#134E48)] bg-[var(--alo-accent-soft,#E7EFED)]"
          : "border-[var(--alo-line,#E4E4DF)] bg-white"
      } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
    >
      <input
        type="radio"
        name={`priceMode-${roomCode}`}
        value={value}
        checked={mode === value}
        disabled={disabled}
        onChange={() => setMode(value)}
        className="mt-1 accent-brand-800"
      />
      <span>
        <span className="block font-bold text-[var(--alo-ink,#1C2624)]">{label}</span>
        <span className="block text-xs text-[var(--alo-muted,#5C6663)]">{help}</span>
      </span>
    </label>
  );

  return (
    <div className="space-y-2" role="radiogroup" aria-label={`Cuánto cobra la habitación ${roomCode}`}>
      {locked && (
        <p className="text-xs text-stone-500">Para cambiar cuánto cobra hace falta permiso para cambiar tarifas.</p>
      )}
      {radio("type", "El precio de su tipo", typeRateText, typeDisabled)}
      {radio(
        "rate",
        "Otra tarifa",
        canPickRate ? "Elegí una de las tarifas creadas." : "Elegir una tarifa pide permiso para ver tarifas.",
        locked || !canPickRate,
      )}
      {mode === "rate" && canPickRate && (
        <SearchSelect
          name="rateId"
          defaultValue={rateId ?? ""}
          placeholder="Elegí una tarifa"
          aria-label={`Tarifa de la habitación ${roomCode}`}
          options={rateOptions}
          required
        />
      )}
      {radio(
        "own",
        "Un precio propio",
        canEditRates ? "Solo para esta habitación." : "Escribir un precio pide permiso para cambiar tarifas.",
        locked || !canEditRates,
      )}
      {mode === "own" && canEditRates && (
        <div className="space-y-3">
          <label className="block text-xs font-bold text-[var(--alo-ink,#1C2624)]">
            Precio por noche ($)
            <input
              name="basePricePesos"
              type="number"
              min="0"
              step="0.01"
              required
              defaultValue={basePesos}
              className={`${inputClass} mt-1 bg-white`}
            />
          </label>
          <label className="block text-xs font-bold text-[var(--alo-ink,#1C2624)]">
            Persona extra ($)
            <input
              name="extraGuestPesos"
              type="number"
              min="0"
              step="0.01"
              defaultValue={extraPesos}
              placeholder="Igual que la noche"
              className={`${inputClass} mt-1 bg-white`}
            />
          </label>
        </div>
      )}

      {/* Lo que no se muestra viaja vacío: así cada opción deja los demás datos como corresponde. */}
      {canPickRate && mode === "type" && <input type="hidden" name="rateId" value="" />}
      {canPickRate && mode === "own" && <input type="hidden" name="rateId" value={rateId ?? ""} />}
      {canEditRates && mode !== "own" && (
        <>
          <input type="hidden" name="basePricePesos" value="" />
          <input type="hidden" name="extraGuestPesos" value="" />
        </>
      )}
    </div>
  );
}
