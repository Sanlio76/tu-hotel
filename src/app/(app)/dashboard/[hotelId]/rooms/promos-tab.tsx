import Link from "next/link";

import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { describePromo, formatDay, promoState, type PromoRow, type PromoState } from "@/lib/promos";
import { createClient } from "@/lib/supabase/server";
import { ActionBar } from "@/components/ui/action-bar";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";
const shortInputClass =
  "min-h-[var(--alo-control-h,44px)] w-28 rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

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
  if (state.kind === "expired") return <span className="rounded-full bg-stone-200 px-2.5 py-1 text-xs font-bold text-stone-600">Vencida</span>;
  if (state.kind === "upcoming") {
    return (
      <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-bold text-sky-800">
        Próxima · en {state.startsIn} días
      </span>
    );
  }
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-bold ${
        state.kind === "expiring" ? "bg-amber-100 text-amber-900" : "bg-[var(--alo-accent-soft,#E7EFED)] text-[var(--alo-accent,#134E48)]"
      }`}
    >
      Vigente{state.kind === "permanent" ? " · sin vencimiento" : state.kind === "expiring" ? " · por vencer" : ""}
    </span>
  );
}

/** Valor grande de la tarjeta: «10 % de descuento» o «$ 270.000 por 3 noches». */
function promoValue(promo: PromoRow): { big: string; small: string } {
  if (promo.kind === "discount" && promo.discount_percent != null) {
    return { big: `${promo.discount_percent} %`, small: "de descuento" };
  }
  if (promo.kind === "package" && promo.package_price_cents != null && promo.package_nights != null) {
    return {
      big: formatMoney(promo.package_price_cents),
      small: `por ${promo.package_nights} ${promo.package_nights === 1 ? "noche" : "noches"}`,
    };
  }
  return { big: describePromo(promo), small: "" };
}

/** Detalle corto de la tarjeta: fechas · base · prioridad (+ mínimo si hay). */
function promoDetail(promo: PromoRow): string {
  const range =
    promo.starts_on && promo.ends_on
      ? `${formatDay(promo.starts_on)} al ${formatDay(promo.ends_on)}`
      : promo.starts_on
        ? `desde el ${formatDay(promo.starts_on)}`
        : promo.ends_on
          ? `hasta el ${formatDay(promo.ends_on)}`
          : "sin vencimiento";
  const basis = promo.date_basis === "stay" ? "por fecha de ingreso" : "por día de reserva";
  const min = promo.min_nights ? ` · desde ${promo.min_nights} noches` : "";
  return `${range} · ${basis} · prioridad ${promo.priority}${min}`;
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
  const panelOpen = Boolean(editing || query.nuevo);
  const changingMin = query.cambiar === "estadia" && canEdit && !panelOpen;
  const minSummary = [
    ...rates.filter((r) => r.min_nights != null).map((r) => `${r.name}: ${r.min_nights} noches`),
    ...restrictions.map((r) => `${r.name}: ${r.min_nights} noches`),
  ].join(" · ");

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

      {rows.length === 0 ? (
        <EmptyState
          title="Todavía no hay promos"
          description="Una promo es un paquete o un descuento sobre la tarifa normal. Al vencer, vuelve la tarifa normal sola."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {rows.map(({ promo, state }) => {
            const promoRates = ratesByPromo.get(promo.id) ?? [];
            const value = promoValue(promo);
            const cardContent = (
              <>
                <span className="flex items-center justify-between gap-2">
                  {stateBadge(state)}
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--alo-muted,#5C6663)]">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </span>
                <span className="alo-display mt-2 block text-xl font-extrabold text-[var(--alo-ink,#1C2624)]">
                  {promo.name}
                </span>
                <span className="mt-1 block">
                  <span className="alo-display text-2xl font-extrabold tabular-nums text-[var(--alo-accent,#134E48)]">
                    {value.big}
                  </span>{" "}
                  {value.small && <span className="text-sm text-[var(--alo-muted,#5C6663)]">{value.small}</span>}
                </span>
                <span className="mt-3 block border-t border-[var(--alo-line,#E4E4DF)] pt-3 text-sm text-[var(--alo-muted,#5C6663)]">
                  {promoDetail(promo)}
                </span>
                <span className="mt-0.5 block text-sm text-[var(--alo-ink,#1C2624)]">
                  {promoRates.length > 0
                    ? `Tarifas: ${promoRates.map((id) => rateName.get(id) ?? "—").join(", ")}`
                    : "Todas las tarifas"}
                </span>
              </>
            );
            return (
              <li
                key={promo.id}
                className="rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] shadow-sm"
              >
                {canEdit ? (
                  <Link
                    href={lodgingHref(hotelId, { tab: "promos", edit: promo.id })}
                    scroll={false}
                    aria-label={`Promo ${promo.name}`}
                    className="block p-5 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                  >
                    {cardContent}
                  </Link>
                ) : (
                  <div className="p-5">{cardContent}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="alo-display text-xl font-extrabold text-[var(--alo-ink,#1C2624)]">Para todo el hotel</h2>
      <section
        aria-labelledby="estadia-minima"
        className="rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] p-5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 id="estadia-minima" className="text-base font-bold text-[var(--alo-ink,#1C2624)]">
              Estadía mínima
            </h3>
            <p className="text-sm text-[var(--alo-muted,#5C6663)]">{minSummary || "Sin mínimo cargado"}</p>
          </div>
          {canEdit && (
            <Link
              href={lodgingHref(hotelId, { tab: "promos", cambiar: "estadia" })}
              scroll={false}
              className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-[var(--alo-accent,#134E48)] underline-offset-2 hover:underline"
            >
              Cambiar
            </Link>
          )}
        </div>
      </section>

      {changingMin && (
        <SidePanel title="Estadía mínima" subtitle="Para todo el hotel" closeHref={closeHref}>
          <div className="space-y-6">
            <p className="text-sm text-stone-600">
              Vale para reservas del panel y de la web, y al mover reservas. Se suma a la del tipo de habitación o la
              del hotel en Configuración: rige la mayor.
            </p>
            <PanelGroup title="Por tarifa">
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
                      className={shortInputClass}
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
              <p className="text-xs text-[var(--alo-muted,#5C6663)]">En noches. Vacío = sin mínimo.</p>
            </PanelGroup>
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Fechas especiales</h3>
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
            <form action={createStayRestriction} className="grid gap-3 sm:grid-cols-2">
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
              <div className="sm:col-span-2">
                <Button type="submit" size="sm">
                  Agregar fecha especial
                </Button>
              </div>
            </form>
          )}
            </div>
          </div>
        </SidePanel>
      )}

      {query.nuevo && canEdit && (
        <SidePanel
          title="Nueva promo"
          subtitle="Paquete o descuento"
          closeHref={closeHref}
          submit={{ form: "promo-new", label: "Crear promo" }}
        >
          <form id="promo-new" action={savePromo}>
            <PromoFields hotelId={hotelId} rates={rates} />
          </form>
        </SidePanel>
      )}

      {editing && canEdit && (
        <SidePanel
          title={editing.name}
          subtitle={describePromo(editing)}
          closeHref={closeHref}
          submit={{ form: "promo-edit", label: "Guardar cambios" }}
          danger={
            <form action={archivePromo}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="promoId" value={editing.id} />
              <ConfirmSubmit
                label="Archivar esta promo"
                question={`¿Archivar la promo ${editing.name}? Deja de aplicarse; las reservas hechas conservan su precio.`}
                confirmLabel="Sí, archivar"
              />
            </form>
          }
        >
          <form id="promo-edit" action={savePromo}>
            <PromoFields hotelId={hotelId} rates={rates} promo={editing} rateIds={ratesByPromo.get(editing.id) ?? []} />
          </form>
        </SidePanel>
      )}

      {canEdit && !panelOpen && !changingMin && (
        <ActionBar className="sm:hidden">
          <Link
            href={lodgingHref(hotelId, { tab: "promos", nuevo: "1" })}
            scroll={false}
            className="flex min-h-[var(--alo-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--alo-radius-btn-lg,16px)] bg-[var(--alo-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nueva promo
          </Link>
        </ActionBar>
      )}
    </>
  );
}
