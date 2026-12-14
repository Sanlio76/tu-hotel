import type { HotelAccess } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { describePromo, formatDay, promoState, type PromoRow, type PromoState } from "@/lib/promos";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { FilterTable } from "@/components/ui/filter-table";
import { primaryActionClass } from "@/components/ui/page-template";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";

import {
  archivePromo,
  archiveStayRestriction,
  createStayRestriction,
  savePromo,
  setRateMinNights,
} from "../rates/promos/actions";
import { lodgingHref, type LodgingParams } from "./lodging-url";
import { PromoFields, type PromoRateRow } from "./promo-fields";

type RestrictionRow = { id: string; name: string; starts_on: string; ends_on: string; min_nights: number };

/** Estado visible de una promo: Vigente, Próxima o Vencida (las promos no se pausan). */
function stateBadge(state: PromoState) {
  if (state.kind === "expired") return <span className="rounded-full bg-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600">Vencida</span>;
  if (state.kind === "upcoming") {
    return (
      <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-medium text-sky-800">
        Próxima · en {state.startsIn} días
      </span>
    );
  }
  return (
    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800">
      Vigente{state.kind === "permanent" ? " · sin vencimiento" : state.kind === "expiring" ? " · por vencer" : ""}
    </span>
  );
}

/**
 * Pestaña Promos: lista de promos con su estado y panel lateral para crear o
 * editar; debajo, la estadía mínima. Reutiliza las acciones y reglas de
 * siempre (no cambian promos ni estadía mínima).
 */
export async function PromosTab({ hotel, query }: { hotel: HotelAccess; query: LodgingParams }) {
  const hotelId = hotel.hotelId;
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
  const rates = (rateData ?? []) as PromoRateRow[];
  const restrictions = (restrictionData ?? []) as RestrictionRow[];
  const rateName = new Map(rates.map((r) => [r.id, r.name]));
  const ratesByPromo = new Map<string, string[]>();
  for (const link of (linkData ?? []) as Array<{ promo_id: string; rate_id: string }>) {
    ratesByPromo.set(link.promo_id, [...(ratesByPromo.get(link.promo_id) ?? []), link.rate_id]);
  }
  const rows = promos.map((promo) => ({ promo, state: promoState(promo, today) }));
  const expiring = rows.filter((x) => x.state.kind === "expiring");

  const closeHref = lodgingHref(hotelId, { tab: "promos" });
  const editing = query.edit ? promos.find((p) => p.id === query.edit) : undefined;

  return (
    <>
      {expiring.map(({ promo, state }) => (
        <Alert key={promo.id} tone="warning">
          La promo «{promo.name}» vence{" "}
          {state.kind === "expiring" && state.daysLeft === 0
            ? "hoy"
            : `el ${formatDay(promo.ends_on!)} (en ${state.kind === "expiring" ? state.daysLeft : 0} días)`}
          . Después vuelve la tarifa normal.
        </Alert>
      ))}

      <FilterTable
        rows={rows}
        rowKey={(row) => row.promo.id}
        rowHref={canEdit ? (row) => lodgingHref(hotelId, { tab: "promos", edit: row.promo.id }) : undefined}
        rowLabel={(row) => `Promo ${row.promo.name}`}
        columns={[
          {
            key: "name",
            label: "Promo",
            render: (row) => <span className="font-semibold text-[#1C2624]">{row.promo.name}</span>,
          },
          {
            key: "what",
            label: "Qué es",
            render: (row) => {
              const promoRates = ratesByPromo.get(row.promo.id) ?? [];
              return (
                <span className="text-stone-600">
                  {describePromo(row.promo)}
                  <span className="block text-xs text-stone-400">
                    {promoRates.length > 0
                      ? `Tarifas: ${promoRates.map((id) => rateName.get(id) ?? "—").join(", ")}`
                      : "Todas las tarifas"}
                  </span>
                </span>
              );
            },
          },
          { key: "state", label: "Estado", render: (row) => stateBadge(row.state) },
        ]}
        empty={
          <EmptyState
            title="Todavía no hay promos"
            description="Una promo es un paquete o un descuento sobre la tarifa normal. Al vencer, vuelve la tarifa normal sola."
          />
        }
      />

      <section aria-labelledby="estadia-minima" className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5">
        <div className="space-y-1">
          <h2 id="estadia-minima" className="text-base font-semibold text-stone-900">
            Estadía mínima
          </h2>
          <p className="text-sm text-stone-600">
            Vale para reservas del panel y de la web, y al mover reservas. Se suma a la del tipo de habitación o la
            del hotel en Configuración: rige la mayor.
          </p>
        </div>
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
                      className="min-h-11 w-28 rounded-lg border border-stone-300 px-2"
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
                  {r.name}: noches del {formatDay(r.starts_on)} al {formatDay(r.ends_on)}, mínimo {r.min_nights} noches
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

      {query.nuevo && canEdit && (
        <SidePanel title="Nueva promo" closeHref={closeHref}>
          <form action={savePromo} className="space-y-6">
            <PanelGroup title="Promo">
              <PromoFields hotelId={hotelId} rates={rates} />
            </PanelGroup>
            <button type="submit" className={`${primaryActionClass} w-full`}>
              Crear promo
            </button>
          </form>
        </SidePanel>
      )}

      {editing && canEdit && (
        <SidePanel
          title={editing.name}
          subtitle={describePromo(editing)}
          closeHref={closeHref}
          footer={
            <>
              <button type="submit" form="promo-edit" className={`${primaryActionClass} w-full`}>
                Guardar cambios
              </button>
              <form action={archivePromo} className="border-t border-stone-200 pt-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="promoId" value={editing.id} />
                <ConfirmSubmit
                  label="Archivar esta promo"
                  question={`¿Archivar la promo ${editing.name}? Deja de aplicarse; las reservas hechas conservan su precio.`}
                  confirmLabel="Sí, archivar"
                />
              </form>
            </>
          }
        >
          <form id="promo-edit" action={savePromo} className="space-y-6">
            <PanelGroup title="Promo">
              <PromoFields hotelId={hotelId} rates={rates} promo={editing} rateIds={ratesByPromo.get(editing.id) ?? []} />
            </PanelGroup>
          </form>
        </SidePanel>
      )}
    </>
  );
}
