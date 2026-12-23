"use client";

import { useState } from "react";

import { EXTRA_NIGHTS_LABELS, type PromoRow } from "@/lib/promos";
import { Field } from "@/components/ui/field";
import { PanelGroup } from "@/components/ui/side-panel";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

const EXTRA_NIGHTS_HELP: Record<PromoRow["extra_nights"], string> = {
  extra_at_rate: "Lo habitual",
  repeat_package: "El paquete se repite",
  exact_only: "Si no, tarifa normal",
};

export type PromoRateRow = { id: string; name: string; min_nights: number | null };
type RateRow = PromoRateRow;

function radioCard(selected: boolean, label: string, help: string, input: React.ReactNode) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--alo-radius-btn-lg,16px)] border px-4 py-3 text-sm ${
        selected
          ? "border-[var(--alo-accent,#134E48)] bg-[var(--alo-accent-soft,#E7EFED)]"
          : "border-[var(--alo-line,#E4E4DF)] bg-white"
      }`}
    >
      {input}
      <span>
        <span className="block font-bold text-[var(--alo-ink,#1C2624)]">{label}</span>
        <span className="block text-xs text-[var(--alo-muted,#5C6663)]">{help}</span>
      </span>
    </label>
  );
}

/**
 * Campos de una promo (alta y edición), en cuatro grupos (Paquete 22): Qué es · Cuánto · Cuándo ·
 * A qué se aplica. Una columna en el panel, como en las láminas.
 *
 * Los campos, nombres y validaciones son los de siempre: en «Cuánto» solo se MUESTRAN los del tipo
 * elegido, pero los otros siguen en el formulario (ocultos), igual que antes se enviaban todos.
 */
export function PromoFields({
  hotelId,
  rates,
  promo,
  rateIds,
}: {
  hotelId: string;
  rates: RateRow[];
  promo?: PromoRow;
  rateIds?: string[];
}) {
  const [kind, setKind] = useState<PromoRow["kind"]>(promo?.kind ?? "package");
  const [basis, setBasis] = useState<PromoRow["date_basis"]>(promo?.date_basis ?? "stay");
  const [extraNights, setExtraNights] = useState<PromoRow["extra_nights"]>(promo?.extra_nights ?? "extra_at_rate");
  const priorityHelpId = promo ? `promo-priority-help-${promo.id}` : "promo-priority-help-new";
  const radioInputClass = "mt-0.5 accent-[var(--alo-accent,#134E48)]";

  return (
    <div className="space-y-6">
      <input type="hidden" name="hotelId" value={hotelId} />
      {promo && <input type="hidden" name="promoId" value={promo.id} />}

      <PanelGroup title="Qué es">
        <div className="space-y-4">
          <Field label="Nombre" required>
            <input
              name="name"
              required
              minLength={2}
              maxLength={80}
              placeholder="Ej. 3 noches de verano"
              defaultValue={promo?.name}
              className={inputClass}
            />
          </Field>
          <div className="space-y-2">
            <span className="text-sm font-bold text-[var(--alo-ink,#1C2624)]" id="promo-kind-label">
              Tipo
            </span>
            <div className="space-y-2" role="radiogroup" aria-labelledby="promo-kind-label">
              {radioCard(
                kind === "package",
                "Paquete (precio fijo)",
                "Un precio por varias noches",
                <input
                  type="radio"
                  name="kind"
                  value="package"
                  checked={kind === "package"}
                  onChange={() => setKind("package")}
                  className={radioInputClass}
                />,
              )}
              {radioCard(
                kind === "discount",
                "Descuento (%)",
                "Un porcentaje sobre la tarifa normal",
                <input
                  type="radio"
                  name="kind"
                  value="discount"
                  checked={kind === "discount"}
                  onChange={() => setKind("discount")}
                  className={radioInputClass}
                />,
              )}
            </div>
          </div>
          <Field label="Prioridad">
            <input
              name="priority"
              type="number"
              min="0"
              max="10"
              step="1"
              defaultValue={promo?.priority ?? 0}
              aria-describedby={priorityHelpId}
              className={inputClass}
            />
          </Field>
          <p id={priorityHelpId} className="text-xs text-[var(--alo-muted,#5C6663)]">
            De 0 a 10. Si aplican dos promos, gana la de mayor prioridad
          </p>
        </div>
      </PanelGroup>

      <PanelGroup title="Cuánto">
        <div hidden={kind !== "package"} className="space-y-4" data-testid="promo-package-fields">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Noches">
              <input name="packageNights" type="number" min="1" max="60" defaultValue={promo?.package_nights ?? ""} className={inputClass} />
            </Field>
            <Field label="Precio ($)">
              <input
                name="packagePricePesos"
                type="number"
                min="0"
                step="0.01"
                defaultValue={promo?.package_price_cents != null ? promo.package_price_cents / 100 : ""}
                className={inputClass}
              />
            </Field>
          </div>
          <p className="text-xs text-[var(--alo-muted,#5C6663)]">Por habitación, todo el paquete.</p>
          <div className="space-y-2">
            <span className="text-sm font-bold text-[var(--alo-ink,#1C2624)]" id="promo-extra-label">
              Noches de más
            </span>
            <div className="space-y-2" role="radiogroup" aria-labelledby="promo-extra-label">
              {(Object.entries(EXTRA_NIGHTS_LABELS) as Array<[PromoRow["extra_nights"], string]>).map(
                ([value, label]) =>
                  radioCard(
                    extraNights === value,
                    label,
                    EXTRA_NIGHTS_HELP[value],
                    <input
                      key={value}
                      type="radio"
                      name="extraNights"
                      value={value}
                      checked={extraNights === value}
                      onChange={() => setExtraNights(value)}
                      className={radioInputClass}
                    />,
                  ),
              )}
            </div>
          </div>
        </div>
        <div hidden={kind !== "discount"} data-testid="promo-discount-fields">
          <Field label="Descuento (%)">
            <input name="discountPercent" type="number" min="1" max="100" defaultValue={promo?.discount_percent ?? ""} className={inputClass} />
          </Field>
        </div>
      </PanelGroup>

      <PanelGroup title="Cuándo">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Desde (opcional)">
              <input name="startsOn" type="date" defaultValue={promo?.starts_on ?? ""} className={inputClass} />
            </Field>
            <Field label="Hasta (opcional)" help="Vacío = sin vencimiento.">
              <input name="endsOn" type="date" defaultValue={promo?.ends_on ?? ""} className={inputClass} />
            </Field>
          </div>
          <Field label="Mínimo de noches (opcional)">
            <input
              name="minNights"
              type="number"
              min="1"
              max="60"
              placeholder="Sin mínimo"
              defaultValue={promo?.min_nights ?? ""}
              className={inputClass}
            />
          </Field>
          <div className="space-y-2">
            <span className="text-sm font-bold text-[var(--alo-ink,#1C2624)]" id="promo-basis-label">
              Las fechas cuentan por
            </span>
            <div className="space-y-2" role="radiogroup" aria-labelledby="promo-basis-label">
              {radioCard(
                basis === "stay",
                "Fecha de ingreso de la estadía",
                "Cuándo llega el huésped",
                <input
                  type="radio"
                  name="dateBasis"
                  value="stay"
                  checked={basis === "stay"}
                  onChange={() => setBasis("stay")}
                  className={radioInputClass}
                />,
              )}
              {radioCard(
                basis === "booking",
                "Día en que se reserva",
                "Cuándo hace la reserva",
                <input
                  type="radio"
                  name="dateBasis"
                  value="booking"
                  checked={basis === "booking"}
                  onChange={() => setBasis("booking")}
                  className={radioInputClass}
                />,
              )}
            </div>
          </div>
        </div>
      </PanelGroup>

      <PanelGroup title="A qué se aplica">
        <fieldset>
          <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Tarifas (ninguna = todas)</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {rates.map((r) => (
              <label key={r.id} className="cursor-pointer">
                <input
                  type="checkbox"
                  name="rateIds"
                  value={r.id}
                  defaultChecked={rateIds?.includes(r.id)}
                  className="peer sr-only"
                />
                <span className="inline-flex min-h-11 items-center rounded-full border border-[var(--alo-line,#E4E4DF)] bg-white px-4 text-sm font-semibold text-[var(--alo-ink,#1C2624)] transition-colors peer-checked:border-[var(--alo-accent,#134E48)] peer-checked:bg-[var(--alo-accent-soft,#E7EFED)] peer-focus-visible:ring-2 peer-focus-visible:ring-brand-600/40">
                  {r.name}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </PanelGroup>
    </div>
  );
}
