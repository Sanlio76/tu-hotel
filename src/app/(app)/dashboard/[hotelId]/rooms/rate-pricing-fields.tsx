"use client";

import { useState } from "react";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

import {
  MAX_GUESTS,
  PRICING_MODES,
  validateTiers,
  type OccupancyTier,
  type PricingMode,
} from "@/lib/occupancy";

type Row = { min: string; max: string; night: string; weekend: string };

const toPesos = (cents: number | null | undefined) => (cents == null ? "" : String(cents / 100));
const toCents = (text: string): number | null => {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() === "" || !Number.isFinite(value) ? null : Math.round(value * 100);
};

function rowsToTiers(rows: Row[]): OccupancyTier[] {
  return rows.map((r) => ({
    min_guests: Number(r.min),
    max_guests: Number(r.max),
    night_cents: toCents(r.night) ?? -1,
    weekend_night_cents: toCents(r.weekend),
  }));
}

/**
 * Precios de una tarifa (Paquete 23): «Cómo cobra» y, según eso, noche +
 * persona extra o la tabla de tramos por cantidad de personas. Los campos del
 * otro modo se ocultan pero se envían (el servidor usa solo los del modo).
 */
export function RatePricingFields({
  initialMode = "extra_person",
  initialTiers = [],
  nightCents,
  extraCents,
  weekendNightCents,
  weekendExtraCents,
  weekendText,
  maxOccupancy = null,
}: {
  initialMode?: PricingMode;
  initialTiers?: OccupancyTier[];
  nightCents?: number;
  extraCents?: number;
  weekendNightCents?: number | null;
  weekendExtraCents?: number | null;
  weekendText: string;
  /** Capacidad máxima de los tipos que usan la tarifa, para avisar si los tramos no llegan. */
  maxOccupancy?: number | null;
}) {
  const [mode, setMode] = useState<PricingMode>(initialMode);
  const [rows, setRows] = useState<Row[]>(() =>
    initialTiers.length > 0
      ? [...initialTiers]
          .sort((a, b) => a.min_guests - b.min_guests)
          .map((t) => ({
            min: String(t.min_guests),
            max: String(t.max_guests),
            night: toPesos(t.night_cents),
            weekend: toPesos(t.weekend_night_cents),
          }))
      : [{ min: "1", max: "2", night: toPesos(nightCents), weekend: "" }],
  );

  const tiers = rowsToTiers(rows);
  const problem = mode === "by_occupancy" ? validateTiers(tiers) : null;
  const top = tiers.reduce((m, t) => Math.max(m, Number.isFinite(t.max_guests) ? t.max_guests : 0), 0);
  const short = mode === "by_occupancy" && !problem && maxOccupancy !== null && top < maxOccupancy;

  const update = (i: number, key: keyof Row, value: string) =>
    setRows((current) => current.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  const addRow = () =>
    setRows((current) => {
      const last = current[current.length - 1];
      const next = Math.min(MAX_GUESTS, (Number(last?.max) || 0) + 1);
      return [...current, { min: String(next), max: String(next), night: "", weekend: "" }];
    });
  const removeRow = (i: number) => setRows((current) => current.filter((_, j) => j !== i));

  const extra = mode === "extra_person";

  return (
    <>
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Cómo cobra</legend>
        {PRICING_MODES.map((m) => (
          <label
            key={m.value}
            className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--alo-radius-btn-lg,16px)] border px-4 py-3 text-sm ${
              mode === m.value
                ? "border-[var(--alo-accent,#134E48)] bg-[var(--alo-accent-soft,#E7EFED)]"
                : "border-[var(--alo-line,#E4E4DF)] bg-white"
            }`}
          >
            <input
              type="radio"
              name="pricingMode"
              value={m.value}
              checked={mode === m.value}
              onChange={() => setMode(m.value)}
              className="mt-0.5 accent-[var(--alo-accent,#134E48)]"
            />
            <span>
              <span className="block font-bold text-[var(--alo-ink,#1C2624)]">{m.label}</span>
              <span className="block text-xs text-[var(--alo-muted,#5C6663)]">
                {m.value === "by_occupancy" ? "Un precio para cada cantidad" : "Un precio y un adicional"}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      <div hidden={!extra} className="space-y-6">
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Entre semana</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
              Por noche ($)
              <input
                name="nightPesos"
                aria-label="Entre semana, por noche ($)"
                type="number"
                min="0"
                step="0.01"
                required={extra}
                defaultValue={nightCents !== undefined ? nightCents / 100 : undefined}
                className={`${inputClass} mt-1`}
              />
            </label>
            <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
              Persona extra ($)
              <input
                name="extraPesos"
                aria-label="Entre semana, persona extra ($)"
                type="number"
                min="0"
                step="0.01"
                defaultValue={extraCents !== undefined ? extraCents / 100 : 0}
                className={`${inputClass} mt-1`}
              />
            </label>
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Fin de semana ({weekendText})</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
              Por noche ($)
              <input
                name="weekendNightPesos"
                aria-label="Fin de semana, por noche ($)"
                type="number"
                min="0"
                step="0.01"
                placeholder="Igual que entre semana"
                defaultValue={toPesos(weekendNightCents)}
                className={`${inputClass} mt-1`}
              />
            </label>
            <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
              Persona extra ($)
              <input
                name="weekendExtraPesos"
                aria-label="Fin de semana, persona extra ($)"
                type="number"
                min="0"
                step="0.01"
                placeholder="Igual que entre semana"
                defaultValue={toPesos(weekendExtraCents)}
                className={`${inputClass} mt-1`}
              />
            </label>
          </div>
        </fieldset>
        <p className="text-xs text-stone-500">Persona extra en 0 = paga lo mismo que la noche.</p>
      </div>

      <div hidden={extra} className="space-y-3">
        <p className="text-sm text-stone-600">
          Una fila por cantidad de personas. Fin de semana vacío = igual que entre semana.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[20rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-stone-500">
                <th className="pb-1 font-medium">Personas</th>
                <th className="pb-1 font-medium">Entre semana ($)</th>
                <th className="pb-1 font-medium">Fin de semana ($)</th>
                <th className="pb-1">
                  <span className="sr-only">Quitar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="align-top">
                  <td className="py-1 pr-2">
                    <div className="grid w-28 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1">
                      <input
                        name="tierMin"
                        type="number"
                        min={1}
                        max={MAX_GUESTS}
                        value={r.min}
                        onChange={(e) => update(i, "min", e.target.value)}
                        aria-label={`Tramo ${i + 1}, desde (personas)`}
                        className={`${inputClass} px-1! text-center`}
                      />
                      <span className="text-stone-500">a</span>
                      <input
                        name="tierMax"
                        type="number"
                        min={1}
                        max={MAX_GUESTS}
                        value={r.max}
                        onChange={(e) => update(i, "max", e.target.value)}
                        aria-label={`Tramo ${i + 1}, hasta (personas)`}
                        className={`${inputClass} px-1! text-center`}
                      />
                    </div>
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      name="tierNight"
                      type="number"
                      min="0"
                      step="0.01"
                      value={r.night}
                      onChange={(e) => update(i, "night", e.target.value)}
                      aria-label={`Tramo ${i + 1}, entre semana ($)`}
                      className={inputClass}
                    />
                  </td>
                  <td className="py-1 pr-2">
                    <input
                      name="tierWeekend"
                      type="number"
                      min="0"
                      step="0.01"
                      value={r.weekend}
                      placeholder="Igual"
                      onChange={(e) => update(i, "weekend", e.target.value)}
                      aria-label={`Tramo ${i + 1}, fin de semana ($)`}
                      className={inputClass}
                    />
                  </td>
                  <td className="py-1">
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(i)}
                        aria-label={`Quitar tramo ${i + 1}`}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
                      >
                        ×
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-medium hover:bg-stone-100"
        >
          + Agregar tramo
        </button>
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        {short && (
          <p className="text-sm text-amber-700">
            Los tramos llegan a {top} {top === 1 ? "persona" : "personas"} y hay tipos para {maxOccupancy}: una
            reserva con más personas no va a tener precio.
          </p>
        )}
      </div>
    </>
  );
}
