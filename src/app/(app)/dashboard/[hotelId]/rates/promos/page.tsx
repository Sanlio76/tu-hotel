import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import {
  EXTRA_NIGHTS_LABELS,
  describePromo,
  formatDay,
  promoState,
  type PromoRow,
} from "@/lib/promos";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";

import {
  archivePromo,
  archiveStayRestriction,
  createStayRestriction,
  savePromo,
  setRateMinNights,
} from "./actions";

type RateRow = { id: string; name: string; min_nights: number | null };
type RestrictionRow = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  min_nights: number;
};

/** Campos de una promo (alta y edición). */
function PromoFields({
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
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <input type="hidden" name="hotelId" value={hotelId} />
      {promo && <input type="hidden" name="promoId" value={promo.id} />}
      <div className="sm:col-span-2">
        <Field label="Nombre" required>
          <input name="name" required minLength={2} maxLength={80} defaultValue={promo?.name} className={inputClass} />
        </Field>
      </div>
      <Field label="Tipo">
        <select name="kind" defaultValue={promo?.kind ?? "package"} className={inputClass}>
          <option value="package">Paquete (precio fijo)</option>
          <option value="discount">Descuento (%)</option>
        </select>
      </Field>
      <Field label="Prioridad" help="Si aplican dos, gana la mayor.">
        <input name="priority" type="number" min="-1000" max="1000" defaultValue={promo?.priority ?? 0} className={inputClass} />
      </Field>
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
      <Field label="Descuento (%)">
        <input name="discountPercent" type="number" min="1" max="100" defaultValue={promo?.discount_percent ?? ""} className={inputClass} />
      </Field>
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
        <div className="mt-1 flex flex-wrap gap-x-4">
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
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-medium text-stone-700">Tarifas (ninguna = todas)</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {rates.map((r) => (
            <label key={r.id} className="inline-flex items-center gap-1.5 text-sm">
              <input type="checkbox" name="rateIds" value={r.id} defaultChecked={rateIds?.includes(r.id)} />
              {r.name}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/**
 * Promos, combos y estadía mínima (D-199, H26, etapa 3). Al vencer, vuelve la
 * tarifa normal sola; se avisa antes y se listan las que no vencen.
 */
export default async function PromosPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok } = await searchParams;
  const hotel = await requirePermission(hotelId, "rates", "view");
  const canEdit = can(hotel.permissions, "rates", "edit");
  const today = hotelToday(hotel.timezone);

  const supabase = await createClient();
  const [{ data: promoData }, { data: linkData }, { data: rateData }, { data: restrictionData }] =
    await Promise.all([
      supabase
        .from("promos")
        .select(
          "id, name, kind, package_nights, package_price_cents, extra_nights, discount_percent, date_basis, starts_on, ends_on, priority, min_nights, created_at",
        )
        .eq("hotel_id", hotelId)
        .is("archived_at", null)
        .order("priority", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("promo_rates").select("promo_id, rate_id").eq("hotel_id", hotelId),
      supabase
        .from("rates")
        .select("id, name, min_nights")
        .eq("hotel_id", hotelId)
        .is("archived_at", null)
        .order("name", { ascending: true }),
      supabase
        .from("stay_restrictions")
        .select("id, name, starts_on, ends_on, min_nights")
        .eq("hotel_id", hotelId)
        .is("archived_at", null)
        .order("starts_on", { ascending: true }),
    ]);

  const promos = (promoData ?? []) as PromoRow[];
  const rates = (rateData ?? []) as RateRow[];
  const restrictions = (restrictionData ?? []) as RestrictionRow[];
  const rateName = new Map(rates.map((r) => [r.id, r.name]));
  const ratesByPromo = new Map<string, string[]>();
  for (const link of (linkData ?? []) as Array<{ promo_id: string; rate_id: string }>) {
    ratesByPromo.set(link.promo_id, [...(ratesByPromo.get(link.promo_id) ?? []), link.rate_id]);
  }

  const withState = promos.map((p) => ({ promo: p, state: promoState(p, today) }));
  const expiring = withState.filter((x) => x.state.kind === "expiring");
  const current = withState.filter((x) => x.state.kind !== "expired");
  const permanent = withState.filter((x) => x.state.kind === "permanent");
  const expired = withState.filter((x) => x.state.kind === "expired");

  return (
    <div className="space-y-8">
      <PageHeader
        title="Promos y estadía mínima"
        description="Promos y combos sobre la tarifa normal. Al vencer, vuelve la tarifa normal sola. Las reservas ya hechas conservan su precio."
        actions={
          <Link href={`/dashboard/${hotelId}/rates`} className="text-sm text-brand-800 underline">
            ← Tarifas
          </Link>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {expiring.map(({ promo, state }) => (
        <Alert key={promo.id} tone="warning">
          La promo «{promo.name}» vence{" "}
          {state.kind === "expiring" && state.daysLeft === 0
            ? "hoy"
            : `el ${formatDay(promo.ends_on!)} (en ${state.kind === "expiring" ? state.daysLeft : 0} días)`}
          . Después vuelve la tarifa normal.
        </Alert>
      ))}

      {canEdit && (
        <details className="rounded-xl border border-stone-200 bg-white p-5">
          <summary className="cursor-pointer text-base font-semibold text-stone-900">Nueva promo</summary>
          <form action={savePromo} className="mt-4 space-y-3">
            <PromoFields hotelId={hotelId} rates={rates} />
            <Button type="submit">Crear promo</Button>
          </form>
        </details>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">Promos ({current.length})</h2>
        {current.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay promos vigentes ni próximas.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {current.map(({ promo, state }) => {
              const promoRates = ratesByPromo.get(promo.id) ?? [];
              return (
                <li key={promo.id} className="space-y-2 px-5 py-4" aria-label={`Promo ${promo.name}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {promo.name}
                        {state.kind === "permanent" && <Badge tone="info">Sin vencimiento</Badge>}
                        {state.kind === "expiring" && <Badge tone="warning">Por vencer</Badge>}
                        {state.kind === "upcoming" && <Badge tone="neutral">Empieza en {state.startsIn} días</Badge>}
                      </p>
                      <p className="text-sm text-stone-600">{describePromo(promo)}</p>
                      <p className="text-xs text-stone-500">
                        {promoRates.length > 0
                          ? `Tarifas: ${promoRates.map((id) => rateName.get(id) ?? "—").join(", ")}`
                          : "Todas las tarifas"}
                      </p>
                    </div>
                    {canEdit && (
                      <form action={archivePromo}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="promoId" value={promo.id} />
                        <Button type="submit" variant="danger" size="sm">
                          Archivar
                        </Button>
                      </form>
                    )}
                  </div>
                  {canEdit && (
                    <details>
                      <summary className="cursor-pointer text-xs font-medium text-brand-800">Editar promo</summary>
                      <form action={savePromo} className="mt-3 space-y-3">
                        <PromoFields hotelId={hotelId} rates={rates} promo={promo} rateIds={promoRates} />
                        <Button type="submit" size="sm">
                          Guardar promo
                        </Button>
                      </form>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="sin-vencimiento" className="space-y-2">
        <h2 id="sin-vencimiento" className="text-base font-semibold text-stone-900">
          Promos sin vencimiento ({permanent.length})
        </h2>
        <p className="text-sm text-stone-600">
          {permanent.length > 0
            ? permanent.map((x) => x.promo.name).join(", ")
            : "Ninguna: todas las promos tienen fecha de fin."}
        </p>
      </section>

      {expired.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-base font-semibold text-stone-900">Vencidas ({expired.length})</h2>
          <ul className="space-y-1 text-sm text-stone-600">
            {expired.map(({ promo }) => (
              <li key={promo.id} className="flex flex-wrap items-center gap-2">
                {promo.name} · venció el {formatDay(promo.ends_on!)} (ya no se aplica)
                {canEdit && (
                  <form action={archivePromo}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="promoId" value={promo.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      Archivar
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="estadia-minima" className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
        <h2 id="estadia-minima" className="text-base font-semibold text-stone-900">
          Estadía mínima
        </h2>
        <p className="text-sm text-stone-600">
          Vale para reservas del panel y de la web, y al mover reservas. Se suma a la que ya tenga la
          tipo de habitación o el hotel en Configuración: rige la mayor.
        </p>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-stone-800">Por tarifa</h3>
          <ul className="space-y-2">
            {rates.map((rate) => (
              <li key={rate.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-40">{rate.name}</span>
                {canEdit ? (
                  <form action={setRateMinNights} className="flex items-center gap-2">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="rateId" value={rate.id} />
                    <input
                      name="minNights"
                      type="number"
                      min="1"
                      max="60"
                      defaultValue={rate.min_nights ?? ""}
                      placeholder="Sin mínimo"
                      aria-label={`Estadía mínima de ${rate.name}`}
                      className="w-28 rounded-lg border border-stone-300 px-2 py-1"
                    />
                    <Button type="submit" variant="secondary" size="sm">
                      Guardar
                    </Button>
                  </form>
                ) : (
                  <span>{rate.min_nights ? `${rate.min_nights} noches` : "Sin mínimo"}</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-stone-800">Fechas especiales</h3>
          {restrictions.length === 0 ? (
            <p className="text-sm text-stone-600">Ninguna.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {restrictions.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  {r.name}: noches del {formatDay(r.starts_on)} al {formatDay(r.ends_on)}, mínimo{" "}
                  {r.min_nights} noches
                  {canEdit && (
                    <form action={archiveStayRestriction}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="id" value={r.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Quitar
                      </Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && (
            <form action={createStayRestriction} className="grid gap-3 sm:grid-cols-5">
              <input type="hidden" name="hotelId" value={hotelId} />
              <div className="sm:col-span-2">
                <Field label="Nombre (p. ej. Fin de año)">
                  <input name="name" required minLength={2} maxLength={80} className={inputClass} />
                </Field>
              </div>
              <Field label="Primera noche">
                <input name="startsOn" type="date" required className={inputClass} />
              </Field>
              <Field label="Última noche">
                <input name="endsOn" type="date" required className={inputClass} />
              </Field>
              <Field label="Mínimo de noches">
                <input name="minNights" type="number" min="1" max="60" required className={inputClass} />
              </Field>
              <div className="sm:col-span-5">
                <Button type="submit" size="sm">
                  Agregar fecha especial
                </Button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
