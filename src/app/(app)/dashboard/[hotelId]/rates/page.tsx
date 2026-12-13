import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { SearchSelect } from "@/components/ui/search-select";

import {
  MIXED_STAY_RULES,
  NIGHT_LABELS,
  asMixedStayRule,
} from "@/lib/stay-price";

import {
  archiveRate,
  assignRate,
  createRate,
  setWeekendSettings,
  updateRate,
} from "./actions";
import { UsdAlertSection } from "./usd-alert-section";

type RateRow = {
  id: string;
  name: string;
  night_cents: number;
  extra_guest_cents: number;
  weekend_night_cents: number | null;
  weekend_extra_guest_cents: number | null;
  is_auto: boolean;
  auto_category_id: string | null;
};

type CategoryRow = { id: string; name: string; rate_id: string | null };
type RoomRow = {
  id: string;
  code: string;
  status: string;
  rate_id: string | null;
  category_id: string | null;
  base_price_cents: number | null;
};

function extraLabel(cents: number): string {
  return cents > 0 ? `${formatMoney(cents)} por persona extra` : "persona extra: igual a la noche";
}

/**
 * Tarifas del hotel (D-199, H26, etapa 1): catálogo, asignación a categorías o
 * a habitaciones elegidas, y baja lógica. Las reservas hechas no cambian.
 */
export default async function RatesPage({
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

  const supabase = await createClient();
  const [
    { data: rateData },
    { data: categoryData },
    { data: roomData },
    { data: hotelRow },
  ] = await Promise.all([
    supabase
      .from("rates")
      .select(
        "id, name, night_cents, extra_guest_cents, weekend_night_cents, weekend_extra_guest_cents, is_auto, auto_category_id",
      )
      .eq("hotel_id", hotelId)
      .is("archived_at", null)
      .order("name", { ascending: true }),
    supabase
      .from("room_categories")
      .select("id, name, rate_id")
      .eq("hotel_id", hotelId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("rooms")
      .select("id, code, status, rate_id, category_id, base_price_cents")
      .eq("hotel_id", hotelId)
      .order("sort_order", { ascending: true }),
    supabase.from("hotels").select("weekend_nights, mixed_stay_rule").eq("id", hotelId).single(),
  ]);
  const weekendNights = ((hotelRow?.weekend_nights ?? [5, 6]) as number[]).map(Number);
  const mixedRule = asMixedStayRule(hotelRow?.mixed_stay_rule);
  const weekendLabel =
    weekendNights.length > 0
      ? weekendNights.map((n) => NIGHT_LABELS[n]?.toLowerCase()).join(", ")
      : "ninguna";

  const rates = (rateData ?? []) as RateRow[];
  const categories = (categoryData ?? []) as CategoryRow[];
  const rooms = (roomData ?? []) as RoomRow[];
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Tarifas"
        description="Precios por noche del hotel. Cada habitación usa su tarifa, o la de su categoría; un precio propio en Habitaciones es una excepción. Cambiar una tarifa no toca las reservas ya hechas."
        actions={
          <Link href={`/dashboard/${hotelId}/rates/promos`} className="text-sm font-medium text-brand-800 underline">
            Promos y estadía mínima →
          </Link>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {canEdit && (
        <section className="grid gap-4 lg:grid-cols-2">
          <details className="rounded-xl border border-stone-200 bg-white p-5">
            <summary className="cursor-pointer text-base font-semibold text-stone-900">
              Nueva tarifa
            </summary>
            <form action={createRate} className="mt-4 grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="hotelId" value={hotelId} />
              <div className="sm:col-span-3">
                <Field label="Nombre" required>
                  <input name="name" required minLength={2} maxLength={80} className={inputClass} />
                </Field>
              </div>
              <Field label="Por noche ($)" required>
                <input name="nightPesos" type="number" min="0" step="0.01" required className={inputClass} />
              </Field>
              <Field label="Persona extra ($)" help="0 = igual que la noche.">
                <input name="extraPesos" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} />
              </Field>
              <div />
              <Field label="Fin de semana, por noche ($)" help="Vacío = igual que entre semana.">
                <input name="weekendNightPesos" type="number" min="0" step="0.01" className={inputClass} />
              </Field>
              <Field label="Fin de semana, persona extra ($)" help="Vacío = la de semana.">
                <input name="weekendExtraPesos" type="number" min="0" step="0.01" className={inputClass} />
              </Field>
              <div className="flex items-end">
                <Button type="submit">Crear tarifa</Button>
              </div>
            </form>
          </details>

          <details className="rounded-xl border border-stone-200 bg-white p-5">
            <summary className="cursor-pointer text-base font-semibold text-stone-900">
              Asignar tarifa
            </summary>
            <form action={assignRate} className="mt-4 space-y-4">
              <input type="hidden" name="hotelId" value={hotelId} />
              <Field
                label="Tarifa"
                help="«Ninguna» solo vale para habitaciones: vuelven a la tarifa de su categoría."
              >
                <SearchSelect
                  name="rateId"
                  allowEmpty
                  emptyLabel="Ninguna (tarifa de la categoría)"
                  placeholder="Elegí una tarifa"
                  aria-label="Tarifa a asignar"
                  options={rates.map((r) => ({
                    value: r.id,
                    label: r.name,
                    description: `${formatMoney(r.night_cents)} por noche`,
                    keywords: r.name,
                  }))}
                />
              </Field>
              {categories.length > 0 && (
                <fieldset>
                  <legend className="text-sm font-medium text-stone-700">Categorías</legend>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {categories.map((c) => (
                      <label key={c.id} className="inline-flex items-center gap-1.5 text-sm">
                        <input type="checkbox" name="categoryIds" value={c.id} />
                        {c.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {rooms.length > 0 && (
                <fieldset>
                  <legend className="text-sm font-medium text-stone-700">
                    Habitaciones (grupo)
                  </legend>
                  <div className="mt-1 flex max-h-48 flex-wrap gap-x-4 gap-y-1 overflow-y-auto">
                    {rooms.map((r) => (
                      <label key={r.id} className="inline-flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          name="roomIds"
                          value={r.id}
                          aria-label={`Habitación ${r.code}`}
                        />
                        {r.code}
                        {r.status !== "active" ? (
                          <span className="text-xs text-stone-500">(inactiva)</span>
                        ) : null}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <Button type="submit">Asignar</Button>
            </form>
          </details>
        </section>
      )}

      <section
        aria-labelledby="fin-de-semana"
        className="space-y-3 rounded-xl border border-stone-200 bg-white p-5"
      >
        <h2 id="fin-de-semana" className="text-base font-semibold text-stone-900">
          Fin de semana
        </h2>
        <p className="text-sm text-stone-600">
          Noches de fin de semana: {weekendLabel}. Estadía mixta:{" "}
          {MIXED_STAY_RULES.find((r) => r.value === mixedRule)?.label.toLowerCase()}. Una
          tarifa sin precio de fin de semana cuesta lo mismo todas las noches.
        </p>
        {canEdit && (
          <form action={setWeekendSettings} className="space-y-3">
            <input type="hidden" name="hotelId" value={hotelId} />
            <fieldset>
              <legend className="text-sm font-medium text-stone-700">
                ¿Qué noches son de fin de semana? (la noche que empieza ese día)
              </legend>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <label key={n} className="inline-flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      name="weekendNights"
                      value={n}
                      defaultChecked={weekendNights.includes(n)}
                    />
                    {NIGHT_LABELS[n]}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-sm font-medium text-stone-700">
                Si la estadía tiene noches de semana y de fin de semana
              </legend>
              <div className="mt-1 space-y-1">
                {MIXED_STAY_RULES.map((r) => (
                  <label key={r.value} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="radio"
                      name="mixedStayRule"
                      value={r.value}
                      defaultChecked={mixedRule === r.value}
                    />
                    {r.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" size="sm">
              Guardar fin de semana
            </Button>
          </form>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">Tarifas ({rates.length})</h2>
        {rates.length === 0 ? (
          <EmptyState
            title="Todavía no hay tarifas"
            description="Cada categoría nueva crea su tarifa automática; también podés crear una desde arriba."
          />
        ) : (
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {rates.map((rate) => {
              const usedByCategories = categories.filter((c) => c.rate_id === rate.id);
              const usedByRooms = rooms.filter((r) => r.rate_id === rate.id);
              const inUse = usedByCategories.length > 0 || usedByRooms.length > 0;
              return (
                <li key={rate.id} className="space-y-2 px-5 py-4" aria-label={`Tarifa ${rate.name}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {rate.name}
                        {rate.is_auto && rate.auto_category_id ? (
                          <Badge tone="neutral">
                            Automática de {categoryName.get(rate.auto_category_id) ?? "categoría"}
                          </Badge>
                        ) : null}
                        {!inUse ? <Badge tone="warning">Sin uso</Badge> : null}
                      </p>
                      <p className="text-sm text-stone-600">
                        {formatMoney(rate.night_cents)} por noche · {extraLabel(rate.extra_guest_cents)}
                      </p>
                      {rate.weekend_night_cents !== null || rate.weekend_extra_guest_cents !== null ? (
                        <p className="text-sm text-stone-600">
                          Fin de semana:{" "}
                          {formatMoney(rate.weekend_night_cents ?? rate.night_cents)} por noche ·{" "}
                          {extraLabel(rate.weekend_extra_guest_cents ?? rate.extra_guest_cents)}
                        </p>
                      ) : null}
                      <p className="text-xs text-stone-500">
                        {usedByCategories.length > 0
                          ? `Categorías: ${usedByCategories.map((c) => c.name).join(", ")}`
                          : "Ninguna categoría"}
                        {" · "}
                        {usedByRooms.length > 0
                          ? `Habitaciones: ${usedByRooms.map((r) => r.code).join(", ")}`
                          : "ninguna habitación propia"}
                      </p>
                    </div>
                    {canEdit && !inUse && (
                      <form action={archiveRate}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="rateId" value={rate.id} />
                        <Button type="submit" variant="danger" size="sm">
                          Archivar
                        </Button>
                      </form>
                    )}
                  </div>
                  {canEdit && (
                    <details>
                      <summary className="cursor-pointer text-xs font-medium text-brand-800">
                        Editar tarifa
                      </summary>
                      <form action={updateRate} className="mt-3 grid max-w-2xl gap-3 sm:grid-cols-4">
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="rateId" value={rate.id} />
                        <div className="sm:col-span-2">
                          <Field label="Nombre">
                            <input
                              name="name"
                              required
                              minLength={2}
                              maxLength={80}
                              defaultValue={rate.name}
                              className={inputClass}
                            />
                          </Field>
                        </div>
                        <Field label="Por noche ($)">
                          <input
                            name="nightPesos"
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            defaultValue={rate.night_cents / 100}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Persona extra ($)">
                          <input
                            name="extraPesos"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={rate.extra_guest_cents / 100}
                            className={inputClass}
                          />
                        </Field>
                        <div className="sm:col-span-2" />
                        <Field label="Fin de semana, noche ($)">
                          <input
                            name="weekendNightPesos"
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Igual"
                            defaultValue={
                              rate.weekend_night_cents !== null ? rate.weekend_night_cents / 100 : ""
                            }
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Fin de semana, extra ($)">
                          <input
                            name="weekendExtraPesos"
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Igual"
                            defaultValue={
                              rate.weekend_extra_guest_cents !== null
                                ? rate.weekend_extra_guest_cents / 100
                                : ""
                            }
                            className={inputClass}
                          />
                        </Field>
                        <div className="sm:col-span-4">
                          <Button type="submit" size="sm">
                            Guardar tarifa
                          </Button>
                        </div>
                      </form>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <UsdAlertSection hotelId={hotelId} timezone={hotel.timezone} canEdit={canEdit} />

      {rooms.some((r) => r.base_price_cents !== null) && (
        <p className="text-sm text-stone-600">
          Con precio propio (excepción, se cambia en Habitaciones):{" "}
          {rooms
            .filter((r) => r.base_price_cents !== null)
            .map((r) => r.code)
            .join(", ")}
          .
        </p>
      )}
    </div>
  );
}
