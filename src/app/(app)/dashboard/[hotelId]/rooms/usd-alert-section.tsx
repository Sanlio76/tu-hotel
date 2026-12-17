import { formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import {
  USD_KINDS,
  asUsdKind,
  checkRate,
  pickQuote,
  usdKindLabel,
} from "@/lib/usd-alert";
import { refreshUsdQuotesIfStale } from "@/lib/usd-quotes";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";

import { setManualUsdQuote, setUsdAlertSettings } from "../rates/actions";

function formatUsd(cents: number): string {
  return `US$ ${(cents / 100).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
}

function formatWhen(iso: string, timezone: string): string {
  return new Date(iso).toLocaleString("es-AR", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Aviso de tarifa desactualizada por dólar (D-199, E.132). Compara el precio
 * de cada tarifa con su referencia en dólares y la cotización elegida por el
 * hotel. NUNCA cambia precios: solo avisa y sugiere.
 *
 * Paquete 20: es una sola opción avanzada para todo el hotel (plegada). La
 * lista de tarifas solo muestra el estado; la referencia en dólares de cada
 * tarifa se carga en su panel, sin un Guardar por fila.
 */
export async function UsdAlertSection({
  hotelId,
  timezone,
  canEdit,
}: {
  hotelId: string;
  timezone: string;
  canEdit: boolean;
}) {
  const supabase = await createClient();
  const { data: hotelRow } = await supabase
    .from("hotels")
    .select("currency, usd_rate_kind, usd_alert_margin_percent, usd_manual_cents, usd_manual_at")
    .eq("id", hotelId)
    .single();
  // El aviso compara pesos con dólares: solo tiene sentido en hoteles en pesos.
  if (!hotelRow || hotelRow.currency !== "ARS") return null;

  const fetchResult = await refreshUsdQuotesIfStale();
  const kind = asUsdKind(hotelRow.usd_rate_kind);
  const margin = Number(hotelRow.usd_alert_margin_percent ?? 10);
  const [{ data: autoQuote }, { data: rateData }] = await Promise.all([
    supabase.from("usd_quotes").select("sell_cents, quoted_at").eq("kind", kind).maybeSingle(),
    supabase
      .from("rates")
      .select("id, name, night_cents, reference_usd_cents")
      .eq("hotel_id", hotelId)
      .is("archived_at", null)
      .order("name", { ascending: true }),
  ]);
  const quote = pickQuote(
    autoQuote ? { sell_cents: autoQuote.sell_cents as number, quoted_at: autoQuote.quoted_at as string } : null,
    { cents: hotelRow.usd_manual_cents as number | null, at: hotelRow.usd_manual_at as string | null },
  );
  const rates = (rateData ?? []) as Array<{
    id: string;
    name: string;
    night_cents: number;
    reference_usd_cents: number | null;
  }>;
  const checks = rates.map((rate) => ({
    rate,
    check: checkRate(rate.night_cents, rate.reference_usd_cents, quote, margin),
  }));
  const outdated = checks.filter((c) => c.check.status === "outdated");

  return (
    <details
      aria-labelledby="aviso-dolar"
      className="group space-y-4 rounded-2xl border border-stone-200 bg-white shadow-sm p-5"
      open={outdated.length > 0}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
        <span>
          <span className="block text-xs font-semibold uppercase tracking-wide text-stone-500">Opciones avanzadas</span>
          <span id="aviso-dolar" className="block text-base font-semibold text-stone-900">
            Aviso por dólar
          </span>
        </span>
        <span className="text-sm text-brand-800 group-open:hidden">Ver</span>
      </summary>
      <p className="text-sm text-stone-600">
        Para todo el hotel: compara cada tarifa con su precio de referencia en dólares (se carga en el panel de
        cada tarifa). Solo avisa: los precios se cambian a mano.
      </p>

      {quote ? (
        <p className="text-sm text-stone-700" data-testid="usd-quote">
          Dólar {usdKindLabel(kind).toLowerCase()} (venta):{" "}
          <span className="font-semibold">{formatMoney(quote.sellCents)}</span> ·{" "}
          {quote.source === "manual" ? "cargado a mano" : "DolarApi"} · dato del {formatWhen(quote.quotedAt, timezone)}
        </p>
      ) : (
        <Alert tone="warning">
          No hay cotización del dólar {usdKindLabel(kind).toLowerCase()}: la fuente no respondió. Podés cargarla a mano.
        </Alert>
      )}
      {quote && fetchResult.failed && quote.source === "dolarapi" && (
        <p className="text-xs text-amber-800">
          La fuente no respondió ahora: se muestra el último dato guardado. Si es viejo, cargá la cotización a mano.
        </p>
      )}

      {outdated.length > 0 && (
        <Alert tone="warning">
          {outdated.length === 1
            ? "1 tarifa quedó desactualizada"
            : `${outdated.length} tarifas quedaron desactualizadas`}{" "}
          respecto del dólar (margen {margin} %). Nada se cambia solo.
        </Alert>
      )}

      <ul className="divide-y divide-stone-100">
        {checks.map(({ rate, check }) => (
          <li key={rate.id} className="flex flex-wrap items-center gap-3 py-2 text-sm" aria-label={`Dólar ${rate.name}`}>
            <span className="min-w-40 font-medium">{rate.name}</span>
            <span className="text-stone-600">{formatMoney(rate.night_cents)} por noche</span>
            {check.status === "outdated" && (
              <Badge tone="warning">
                Desactualizada: {check.diffPercent > 0 ? "+" : ""}
                {check.diffPercent} % · sugerido {formatMoney(check.suggestedCents)}
              </Badge>
            )}
            {check.status === "ok" && (
              <Badge tone="success">Al día ({check.diffPercent > 0 ? "+" : ""}{check.diffPercent} %)</Badge>
            )}
            {check.status === "no_reference" && <span className="text-xs text-stone-500">Sin referencia en dólares</span>}
            <span className="ml-auto text-stone-600">
              {rate.reference_usd_cents != null ? formatUsd(rate.reference_usd_cents) : "—"}
            </span>
          </li>
        ))}
      </ul>

      {canEdit && (
        <div className="grid gap-4 border-t border-stone-100 pt-4 lg:grid-cols-2">
          <form action={setUsdAlertSettings} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="hotelId" value={hotelId} />
            <Field label="Dólar que usa el hotel">
              <select name="usdKind" defaultValue={kind} className={inputClass}>
                {USD_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Margen de aviso (%)" help="Diferencia desde la que se avisa.">
              <input name="marginPercent" type="number" min="1" max="100" defaultValue={margin} required className={inputClass} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm">
                Guardar aviso
              </Button>
            </div>
          </form>
          <div className="space-y-2">
            <form action={setManualUsdQuote} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="hotelId" value={hotelId} />
              <Field label="Cotización a mano ($ por dólar)" help="Si la fuente falla. Se usa la más nueva.">
                <input name="manualPesos" type="number" min="1" step="0.01" required className={inputClass} />
              </Field>
              <Button type="submit" variant="secondary" size="sm">
                Cargar cotización
              </Button>
            </form>
            {hotelRow.usd_manual_cents && hotelRow.usd_manual_at && (
              <form action={setManualUsdQuote} className="flex items-center gap-2 text-xs text-stone-600">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="clear" value="1" />
                A mano: {formatMoney(hotelRow.usd_manual_cents as number)} del{" "}
                {formatWhen(hotelRow.usd_manual_at as string, timezone)}
                <Button type="submit" variant="ghost" size="sm">
                  Quitar
                </Button>
              </form>
            )}
          </div>
        </div>
      )}
    </details>
  );
}
