/**
 * Aviso de tarifa desactualizada por dólar (D-199, E.132). Funciones puras:
 * nada de acá cambia precios, solo compara y sugiere.
 */

export const USD_KINDS = [
  { value: "oficial", label: "Oficial" },
  { value: "blue", label: "Blue" },
  { value: "bolsa", label: "MEP (bolsa)" },
  { value: "contadoconliqui", label: "Contado con liquidación" },
  { value: "mayorista", label: "Mayorista" },
  { value: "cripto", label: "Cripto" },
  { value: "tarjeta", label: "Tarjeta" },
] as const;

export type UsdKind = (typeof USD_KINDS)[number]["value"];

export function asUsdKind(value: unknown): UsdKind {
  return USD_KINDS.some((k) => k.value === value) ? (value as UsdKind) : "oficial";
}

export function usdKindLabel(kind: UsdKind): string {
  return USD_KINDS.find((k) => k.value === kind)?.label ?? kind;
}

/** Cotización usada: pesos por dólar (centavos), de dónde sale y desde cuándo. */
export type UsdQuote = {
  sellCents: number;
  source: "dolarapi" | "manual";
  quotedAt: string;
};

/** Fila de DolarApi (`/v1/dolares`). */
export type DolarApiRow = {
  casa?: unknown;
  compra?: unknown;
  venta?: unknown;
  fechaActualizacion?: unknown;
};

export type ParsedQuote = {
  kind: UsdKind;
  buy_cents: number | null;
  sell_cents: number;
  quoted_at: string;
};

function toCents(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) return null;
  return Math.round(n * 100);
}

/** Valida la respuesta de DolarApi; descarta filas raras en lugar de fallar. */
export function parseDolarApi(data: unknown): ParsedQuote[] {
  if (!Array.isArray(data)) return [];
  const out: ParsedQuote[] = [];
  for (const row of data as DolarApiRow[]) {
    if (!row || typeof row !== "object") continue;
    if (!USD_KINDS.some((k) => k.value === row.casa)) continue;
    const sell = toCents(row.venta);
    const date = typeof row.fechaActualizacion === "string" ? new Date(row.fechaActualizacion) : null;
    if (sell === null || !date || Number.isNaN(date.getTime())) continue;
    out.push({
      kind: row.casa as UsdKind,
      buy_cents: toCents(row.compra),
      sell_cents: sell,
      quoted_at: date.toISOString(),
    });
  }
  return out;
}

/**
 * Elige la cotización: la más nueva entre la de la fuente (del dólar elegido)
 * y la cargada a mano.
 */
export function pickQuote(
  auto: { sell_cents: number; quoted_at: string } | null,
  manual: { cents: number | null; at: string | null },
): UsdQuote | null {
  const fromManual: UsdQuote | null =
    manual.cents && manual.at ? { sellCents: manual.cents, source: "manual", quotedAt: manual.at } : null;
  const fromAuto: UsdQuote | null = auto
    ? { sellCents: auto.sell_cents, source: "dolarapi", quotedAt: auto.quoted_at }
    : null;
  if (fromManual && fromAuto) {
    return new Date(fromManual.quotedAt) >= new Date(fromAuto.quotedAt) ? fromManual : fromAuto;
  }
  return fromManual ?? fromAuto;
}

/**
 * Deriva la referencia en dólares desde el precio actual (opción A de la
 * etapa de pruebas): convierte night_cents con la cotización elegida y
 * redondea al dólar entero más cercano (mínimo US$ 1). Cambia la REFERENCIA,
 * nunca el precio.
 */
export function deriveReferenceUsdCents(nightCents: number, sellCents: number): number {
  if (!Number.isFinite(nightCents) || !Number.isFinite(sellCents) || nightCents <= 0 || sellCents <= 0) {
    return 0;
  }
  return Math.max(100, Math.round(nightCents / sellCents) * 100);
}

export type RateCheck =
  | { status: "no_reference" }
  | { status: "no_quote" }
  | { status: "ok" | "outdated"; suggestedCents: number; diffPercent: number };

/**
 * Compara el precio en pesos con el de referencia en dólares. `outdated` si la
 * diferencia (en más o en menos) supera el margen. El sugerido se redondea a
 * $100. Nunca cambia el precio.
 */
export function checkRate(
  nightCents: number,
  referenceUsdCents: number | null,
  quote: UsdQuote | null,
  marginPercent: number,
): RateCheck {
  if (!referenceUsdCents) return { status: "no_reference" };
  if (!quote) return { status: "no_quote" };
  const expected = (referenceUsdCents * quote.sellCents) / 100;
  const suggestedCents = Math.max(10_000, Math.round(expected / 10_000) * 10_000);
  const diffPercent = expected > 0 ? Math.round(((nightCents - expected) / expected) * 1000) / 10 : 0;
  return {
    status: Math.abs(diffPercent) > marginPercent ? "outdated" : "ok",
    suggestedCents,
    diffPercent,
  };
}
