"use client";

import { useState } from "react";

import { EXTRA_NIGHTS_LABELS, type PromoRow } from "@/lib/promos";
import { Field, inputClass } from "@/components/ui/field";
import { PanelGroup } from "@/components/ui/side-panel";

export type PromoRateRow = { id: string; name: string; min_nights: number | null };
type RateRow = PromoRateRow;

/**
 * Campos de una promo (alta y edición), en cuatro grupos (Paquete 22): Qué es · Cuánto · Cuándo ·
 * A qué se aplica. Dos columnas en escritorio y una en celular, dentro del panel ancho.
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
  const priorityHelpId = promo ? `promo-priority-help-${promo.id}` : "promo-priority-help-new";

  return (
    <div className="space-y-6">
      <input type="hidden" name="hotelId" value={hotelId} />
      {promo && <input type="hidden" name="promoId" value={promo.id} />}

      <PanelGroup title="Qué es">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Nombre" required>
              <input name="name" required minLength={2} maxLength={80} defaultValue={promo?.name} className={inputClass} />
            </Field>
          </div>
          <Field label="Tipo">
            <select
              name="kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as PromoRow["kind"])}
              className={inputClass}
            >
              <option value="package">Paquete (precio fijo)</option>
              <option value="discount">Descuento (%)</option>
            </select>
          </Field>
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
          <p id={priorityHelpId} className="text-xs text-stone-500 sm:col-span-2">
            De 0 a 10. Si aplican dos promos, gana la de mayor prioridad
          </p>
        </div>
      </PanelGroup>

      <PanelGroup title="Cuánto">
        <div hidden={kind !== "package"} className="grid gap-4 sm:grid-cols-2" data-testid="promo-package-fields">
          <Field label="Paquete: noches">
            <input name="packageNights" type="number" min="1" max="60" defaultValue={promo?.package_nights ?? ""} className={inputClass} />
          </Field>
          <Field label="Paquete: precio ($)" help="Por habitación, todo el paquete.">
            <input
              name="packagePricePesos"
              type="number"
              min="0"
              step="0.01"
              defaultValue={promo?.package_price_cents != null ? promo.package_price_cents / 100 : ""}
              className={inputClass}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Paquete: noches de más">
              <select name="extraNights" defaultValue={promo?.extra_nights ?? "extra_at_rate"} className={inputClass}>
                {Object.entries(EXTRA_NIGHTS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
        <div hidden={kind !== "discount"} className="grid gap-4 sm:grid-cols-2" data-testid="promo-discount-fields">
          <Field label="Descuento (%)">
            <input name="discountPercent" type="number" min="1" max="100" defaultValue={promo?.discount_percent ?? ""} className={inputClass} />
          </Field>
        </div>
      </PanelGroup>

      <PanelGroup title="Cuándo">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Desde (opcional)">
            <input name="startsOn" type="date" defaultValue={promo?.starts_on ?? ""} className={inputClass} />
          </Field>
          <Field label="Hasta (opcional)" help="Vacío = sin vencimiento.">
            <input name="endsOn" type="date" defaultValue={promo?.ends_on ?? ""} className={inputClass} />
          </Field>
          <Field label="Mínimo de noches (opcional)">
            <input name="minNights" type="number" min="1" max="60" defaultValue={promo?.min_nights ?? ""} className={inputClass} />
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-medium text-stone-700">Las fechas cuentan por</legend>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              <label className="inline-flex items-center gap-1.5 text-sm">
                <input type="radio" name="dateBasis" value="stay" defaultChecked={(promo?.date_basis ?? "stay") === "stay"} />
                Fecha de ingreso de la estadía
              </label>
              <label className="inline-flex items-center gap-1.5 text-sm">
                <input type="radio" name="dateBasis" value="booking" defaultChecked={promo?.date_basis === "booking"} />
                Día en que se reserva
              </label>
            </div>
          </fieldset>
        </div>
      </PanelGroup>

      <PanelGroup title="A qué se aplica">
        <fieldset>
          <legend className="text-sm font-medium text-stone-700">Tarifas (ninguna = todas)</legend>
          <div className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {rates.map((r) => (
              <label key={r.id} className="inline-flex items-center gap-1.5 text-sm">
                <input type="checkbox" name="rateIds" value={r.id} defaultChecked={rateIds?.includes(r.id)} />
                {r.name}
              </label>
            ))}
          </div>
        </fieldset>
      </PanelGroup>
    </div>
  );
}
