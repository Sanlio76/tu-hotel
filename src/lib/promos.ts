import { formatMoney } from "@/lib/format";

/** Promos y combos (D-199, E.131): estado y textos para las pantallas. */

export type PromoRow = {
  id: string;
  name: string;
  kind: "package" | "discount";
  package_nights: number | null;
  package_price_cents: number | null;
  extra_nights: "extra_at_rate" | "repeat_package" | "exact_only";
  discount_percent: number | null;
  date_basis: "stay" | "booking";
  starts_on: string | null;
  ends_on: string | null;
  priority: number;
  min_nights: number | null;
  created_at: string;
};

/** Días antes del vencimiento en que se avisa. */
export const PROMO_EXPIRY_WARNING_DAYS = 7;

export const EXTRA_NIGHTS_LABELS: Record<PromoRow["extra_nights"], string> = {
  extra_at_rate: "Paquete + noches de más a tarifa normal",
  repeat_package: "Paquetes enteros + el resto a tarifa normal",
  exact_only: "Solo si la estadía dura exactamente el paquete",
};

export type PromoState =
  | { kind: "upcoming"; startsIn: number }
  | { kind: "permanent" }
  | { kind: "active"; daysLeft: number }
  | { kind: "expiring"; daysLeft: number }
  | { kind: "expired" };

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10));
  const b = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** Estado de la promo respecto de hoy (fecha del hotel). */
export function promoState(promo: Pick<PromoRow, "starts_on" | "ends_on">, today: string): PromoState {
  if (promo.ends_on && promo.ends_on < today) return { kind: "expired" };
  if (promo.starts_on && promo.starts_on > today) {
    return { kind: "upcoming", startsIn: daysBetween(today, promo.starts_on) };
  }
  if (!promo.ends_on) return { kind: "permanent" };
  const daysLeft = daysBetween(today, promo.ends_on);
  return daysLeft <= PROMO_EXPIRY_WARNING_DAYS
    ? { kind: "expiring", daysLeft }
    : { kind: "active", daysLeft };
}

export function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Resumen de una línea: «Paquete 2 noches por $ 15.000 · −10 %». */
export function describePromo(promo: PromoRow): string {
  const what =
    promo.kind === "package"
      ? `Paquete de ${promo.package_nights} ${promo.package_nights === 1 ? "noche" : "noches"} por ${formatMoney(promo.package_price_cents ?? 0)} (${EXTRA_NIGHTS_LABELS[promo.extra_nights].toLowerCase()})`
      : `${promo.discount_percent} % de descuento`;
  const basis = promo.date_basis === "stay" ? "por fecha de ingreso" : "por día de reserva";
  const range =
    promo.starts_on && promo.ends_on
      ? `del ${formatDay(promo.starts_on)} al ${formatDay(promo.ends_on)}`
      : promo.starts_on
        ? `desde el ${formatDay(promo.starts_on)}, sin vencimiento`
        : promo.ends_on
          ? `hasta el ${formatDay(promo.ends_on)}`
          : "sin vencimiento";
  const min = promo.min_nights ? ` · desde ${promo.min_nights} noches` : "";
  return `${what} · ${range} (${basis}) · prioridad ${promo.priority}${min}`;
}
