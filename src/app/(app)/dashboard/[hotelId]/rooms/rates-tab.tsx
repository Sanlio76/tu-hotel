import Link from "next/link";

import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { childBandsSummary, tiersSummary } from "@/lib/occupancy";
import { can } from "@/lib/permissions";
import { MIXED_STAY_RULES, NIGHT_LABELS } from "@/lib/stay-price";
import type { RateAssignmentItem } from "@/lib/rate-assignment";
import { ActionBar } from "@/components/ui/action-bar";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { primaryActionClass } from "@/components/ui/page-template";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

import {
  archiveRate,
  archiveRateExtra,
  createRate,
  createRateExtra,
  deriveRateReferenceUsd,
  setChildAgeBands,
  setRateReferenceUsd,
  setWeekendSettings,
  updateRate,
  updateRateExtra,
} from "../rates/actions";
import { ChildBandsFields } from "./child-bands-fields";
import { loadLodgingBase, type RateRow } from "./lodging-data";
import { lodgingHref, nightsText, type LodgingParams } from "./lodging-url";
import { RateAssignForm } from "./rate-assign-form";
import { RateNameInput } from "./rate-name-input";
import { RatePricingFields } from "./rate-pricing-fields";
import { UsdAlertSection } from "./usd-alert-section";

type RoomPrice = { room_id: string; rate_id: string | null; source: string };
type RoomRow = { id: string; code: string; status: string; base_price_cents: number | null };
type ExtraRow = {
  id: string;
  rate_id: string;
  name: string;
  amount_cents: number;
  currency: string;
  mode: string;
};

const extraModeLabel = (mode: string) => (mode === "per_night" ? "por noche" : "por estadía");
const extraText = (e: ExtraRow) => `${e.name} ${formatMoney(e.amount_cents)} (${extraModeLabel(e.mode)})`;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Campos de una tarifa (alta y edición): nombre y «Cómo cobra» con sus
 * precios (Paquete 23), para `createRate` / `updateRate`.
 */
function RateFields({
  rate,
  weekendText,
  maxOccupancy,
  existingNames = [],
}: {
  rate?: RateRow;
  weekendText: string;
  maxOccupancy: number | null;
  /** Solo en el alta: nombres para el aviso suave de tarifas «de semana» (paso 3). */
  existingNames?: string[];
}) {
  return (
    <>
      <RateNameInput defaultValue={rate?.name} existingNames={existingNames} />
      <RatePricingFields
        initialMode={rate?.pricing_mode}
        initialTiers={rate?.occupancy}
        nightCents={rate?.night_cents}
        extraCents={rate?.extra_guest_cents}
        weekendNightCents={rate?.weekend_night_cents}
        weekendExtraCents={rate?.weekend_extra_guest_cents}
        weekendText={weekendText}
        maxOccupancy={maxOccupancy}
      />
    </>
  );
}

/**
 * Pestaña Tarifas: tabla con precio entre semana y de fin de semana y a qué
 * se aplica; panel lateral para crear o editar; qué noches son fin de semana
 * (una vez por hotel) y el aviso por dólar como opción avanzada.
 */
export async function RatesTab({ hotel, query }: { hotel: HotelAccess; query: LodgingParams }) {
  const hotelId = hotel.hotelId;
  const canEdit = can(hotel.permissions, "rates", "edit");

  const { supabase, categories, rates, weekend, childBands } = await loadLodgingBase(hotel);
  const [{ data: roomData }, { data: priceRows }, { data: usdData }, { data: extrasData }] = await Promise.all([
    supabase
      .from("rooms")
      .select("id, code, status, base_price_cents")
      .eq("hotel_id", hotelId)
      .order("sort_order", { ascending: true }),
    supabase.rpc("hotel_room_prices", { p_hotel_id: hotelId }),
    supabase.from("rates").select("id, reference_usd_cents").eq("hotel_id", hotelId).is("archived_at", null),
    supabase
      .from("rate_extras")
      .select("id, rate_id, name, amount_cents, currency, mode")
      .eq("hotel_id", hotelId)
      .is("archived_at", null)
      .order("created_at", { ascending: true }),
  ]);
  const extrasByRate = new Map<string, ExtraRow[]>();
  for (const e of (extrasData ?? []) as ExtraRow[]) {
    extrasByRate.set(e.rate_id, [...(extrasByRate.get(e.rate_id) ?? []), e]);
  }
  const rooms = (roomData ?? []) as RoomRow[];
  const usdByRate = new Map(
    ((usdData ?? []) as Array<{ id: string; reference_usd_cents: number | null }>).map((r) => [
      r.id,
      r.reference_usd_cents,
    ]),
  );
  // Habitaciones que hoy cobran cada tarifa (la propia o la de su tipo; sin precio propio).
  const roomsByRate = new Map<string, number>();
  const roomRefsByRate = new Map<string, Array<{ id: string; code: string }>>();
  const roomCodeById = new Map(rooms.map((r) => [r.id, r.code]));
  const priceByRoom = new Map<string, RoomPrice>();
  for (const p of (priceRows ?? []) as RoomPrice[]) {
    priceByRoom.set(p.room_id, p);
    if (p.rate_id && (p.source === "room_rate" || p.source === "category_rate")) {
      roomsByRate.set(p.rate_id, (roomsByRate.get(p.rate_id) ?? 0) + 1);
      const code = roomCodeById.get(p.room_id);
      if (code) roomRefsByRate.set(p.rate_id, [...(roomRefsByRate.get(p.rate_id) ?? []), { id: p.room_id, code }]);
    }
  }
  // Ítems para «Aplicar esta tarifa a…» (paso 1): cada tipo con su tarifa
  // directa y cada habitación con la tarifa EFECTIVA que usa hoy (la propia o
  // la de su tipo), para detectar reemplazos. Las de precio propio no usan
  // tarifa: figuran sin conflicto.
  const rateNameById = new Map(rates.map((r) => [r.id, r.name]));
  const categoryItems: RateAssignmentItem[] = categories.map((c) => ({
    id: c.id,
    label: c.name,
    kind: "category",
    currentRateId: c.rate_id,
    currentRateName: c.rate_id ? (rateNameById.get(c.rate_id) ?? null) : null,
  }));
  const roomItems: RateAssignmentItem[] = rooms.map((r) => {
    const p = r.base_price_cents === null ? priceByRoom.get(r.id) : undefined;
    const effectiveId =
      p && p.rate_id && (p.source === "room_rate" || p.source === "category_rate") ? p.rate_id : null;
    return {
      id: r.id,
      label: r.code,
      kind: "room" as const,
      currentRateId: effectiveId,
      currentRateName: effectiveId ? (rateNameById.get(effectiveId) ?? null) : null,
    };
  });
  const weekendText = nightsText(weekend.weekendNights);
  const weekdayText = nightsText([1, 2, 3, 4, 5, 6, 7].filter((n) => !weekend.weekendNights.includes(n)));
  const appliesTo = (rate: RateRow) => {
    const types = categories.filter((c) => c.rate_id === rate.id).map((c) => `Tipo ${c.name}`);
    const count = roomsByRate.get(rate.id) ?? 0;
    const codes = (roomRefsByRate.get(rate.id) ?? []).map((r) => r.code);
    const roomPart = `${count} ${count === 1 ? "habitación" : "habitaciones"}${codes.length > 0 ? ` (${codes.join(", ")})` : ""}`;
    return [...types, roomPart].join(" · ");
  };
  // M4: la columna «Se aplica a» enlaza directo al tipo y a cada habitación
  // que usa la tarifa, para poder reasignarlas sin buscarlas a mano.
  const appliesToCell = (rate: RateRow) => {
    const usedTypes = categories.filter((c) => c.rate_id === rate.id);
    const refs = roomRefsByRate.get(rate.id) ?? [];
    const count = roomsByRate.get(rate.id) ?? 0;
    const linkClass = "font-medium text-stone-800 underline decoration-stone-300 underline-offset-2 hover:text-brand-800";
    return (
      <span className="text-stone-600">
        {usedTypes.map((c, i) => (
          <span key={c.id}>
            {i > 0 ? " · " : null}
            <Link href={lodgingHref(hotelId, { tab: "tipos", edit: c.id })} className={linkClass}>
              Tipo {c.name}
            </Link>
          </span>
        ))}
        {usedTypes.length > 0 ? " · " : null}
        {count} {count === 1 ? "habitación" : "habitaciones"}
        {refs.length > 0 && (
          <>
            {" ("}
            {refs.map((r, i) => (
              <span key={r.id}>
                {i > 0 ? ", " : null}
                <Link href={lodgingHref(hotelId, { tab: "habitaciones", edit: r.id })} className={linkClass}>
                  {r.code}
                </Link>
              </span>
            ))}
            )
          </>
        )}
      </span>
    );
  };
  const inUse = (rate: RateRow) =>
    categories.some((c) => c.rate_id === rate.id) || (roomsByRate.get(rate.id) ?? 0) > 0;

  const closeHref = lodgingHref(hotelId, { tab: "tarifas" });
  const editing = query.edit ? rates.find((r) => r.id === query.edit) : undefined;
  const editingExtras = editing ? (extrasByRate.get(editing.id) ?? []) : [];
  const editingExtra = query.extra ? editingExtras.find((e) => e.id === query.extra) : undefined;
  // «Para todo el hotel» se abre aparte en panel (etapa 14): si ya hay un
  // panel de tarifa abierto (edit/nuevo), no se apila otro encima.
  const panelOpen = Boolean(editing || query.nuevo);
  const changingWeekend = query.cambiar === "finde" && canEdit && !panelOpen;
  const changingChildren = query.cambiar === "menores" && canEdit && !panelOpen;
  const changingDolar = query.cambiar === "dolar" && !panelOpen;
  const byOccupancy = (rate: RateRow) => rate.pricing_mode === "by_occupancy" && rate.occupancy.length > 0;
  /** Capacidad máxima de los tipos que usan la tarifa (aviso si los tramos no llegan). */
  const maxOccupancyOf = (rate?: RateRow) => {
    const caps = categories.filter((c) => rate && c.rate_id === rate.id).map((c) => c.max_occupancy);
    return caps.length > 0 ? Math.max(...caps) : null;
  };
  const ownPriceRooms = rooms.filter((r) => r.base_price_cents !== null);

  return (
    <>
      <p className="text-sm text-[var(--alo-muted,#5C6663)]">
        Cada habitación usa una sola tarifa. Cargá el precio de entre semana y el de fin de semana en la misma
        tarifa (y por cantidad de personas, si corresponde).
      </p>
      {rates.length === 0 ? (
        <EmptyState
          title="Todavía no hay tarifas"
          description="Cada tipo de habitación nuevo crea su tarifa; también podés crear una con «+ Nueva tarifa»."
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] shadow-sm sm:block">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left text-[11px] font-bold tracking-wider text-[var(--alo-muted,#5C6663)] uppercase">
                  <th className="px-4 py-2.5">Tarifa</th>
                  <th className="px-4 py-2.5">{capitalize(weekdayText)}</th>
                  <th className="px-4 py-2.5">{capitalize(weekendText)}</th>
                  <th className="px-4 py-2.5">Extras</th>
                  <th className="px-4 py-2.5">Se aplica a</th>
                  <th className="px-4 py-2.5">
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--alo-line,#E4E4DF)]">
                {rates.map((rate) => {
                  const extras = extrasByRate.get(rate.id) ?? [];
                  const href = canEdit ? lodgingHref(hotelId, { tab: "tarifas", edit: rate.id }) : undefined;
                  const cell = (content: React.ReactNode, index: number) =>
                    href ? (
                      <Link
                        href={href}
                        aria-label={index === 0 ? rate.name : undefined}
                        aria-hidden={index === 0 ? undefined : true}
                        tabIndex={index === 0 ? undefined : -1}
                        className="block outline-none focus-visible:underline"
                      >
                        {content}
                      </Link>
                    ) : (
                      content
                    );
                  return (
                    <tr key={rate.id} className="hover:bg-stone-50">
                      <td className="px-4 py-2">
                        {cell(<span className="font-bold text-[var(--alo-ink,#1C2624)]">{rate.name}</span>, 0)}
                      </td>
                      <td className="px-4 py-2">
                        {cell(
                          byOccupancy(rate) ? (
                            tiersSummary(rate.occupancy)
                          ) : (
                            <span className="font-bold tabular-nums">{formatMoney(rate.night_cents)}</span>
                          ),
                          1,
                        )}
                      </td>
                      <td className="px-4 py-2">
                        {cell(
                          byOccupancy(rate) ? (
                            rate.occupancy.some((t) => t.weekend_night_cents != null) ? (
                              tiersSummary(rate.occupancy, true)
                            ) : (
                              <span className="text-stone-400">igual</span>
                            )
                          ) : rate.weekend_night_cents != null ? (
                            <span className="font-bold tabular-nums">{formatMoney(rate.weekend_night_cents)}</span>
                          ) : (
                            <span className="text-stone-400">{formatMoney(rate.night_cents)} · igual</span>
                          ),
                          2,
                        )}
                      </td>
                      <td className="px-4 py-2">
                        {cell(
                          extras.length > 0 ? (
                            <span className="text-[var(--alo-muted,#5C6663)]">
                              {extras.map((e) => extraText(e)).join(" · ")}
                            </span>
                          ) : (
                            <span className="text-stone-400">Sin extras</span>
                          ),
                          3,
                        )}
                      </td>
                      <td className="px-4 py-2">
                        {inUse(rate) ? appliesToCell(rate) : <span className="text-amber-700">Sin uso</span>}
                      </td>
                      <td aria-hidden="true" className="px-4 py-2 text-[var(--alo-muted,#5C6663)]">
                        ›
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="space-y-3 sm:hidden">
            {rates.map((rate) => {
              const extras = extrasByRate.get(rate.id) ?? [];
              const href = canEdit ? lodgingHref(hotelId, { tab: "tarifas", edit: rate.id }) : undefined;
              const cardContent = (
                <>
                  <span className="flex items-center justify-between gap-2">
                    <span className="alo-display text-lg font-extrabold text-[var(--alo-ink,#1C2624)]">
                      {rate.name}
                    </span>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--alo-muted,#5C6663)]">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </span>
                  <span className="mt-2 grid grid-cols-2 gap-3">
                    <span>
                      <span className="block text-xs text-[var(--alo-muted,#5C6663)]">
                        {capitalize(weekdayText)}
                      </span>
                      <span className="block text-base font-extrabold tabular-nums text-[var(--alo-ink,#1C2624)]">
                        {byOccupancy(rate) ? tiersSummary(rate.occupancy) : formatMoney(rate.night_cents)}
                      </span>
                    </span>
                    <span>
                      <span className="block text-xs text-[var(--alo-muted,#5C6663)]">
                        {capitalize(weekendText)}
                      </span>
                      {byOccupancy(rate) ? (
                        rate.occupancy.some((t) => t.weekend_night_cents != null) ? (
                          <span className="block text-base font-extrabold tabular-nums text-[var(--alo-ink,#1C2624)]">
                            {tiersSummary(rate.occupancy, true)}
                          </span>
                        ) : (
                          <span className="block text-sm text-stone-400">igual que la semana</span>
                        )
                      ) : rate.weekend_night_cents != null ? (
                        <span className="block text-base font-extrabold tabular-nums text-[var(--alo-ink,#1C2624)]">
                          {formatMoney(rate.weekend_night_cents)}
                        </span>
                      ) : (
                        <>
                          <span className="block text-base font-bold tabular-nums text-[var(--alo-muted,#5C6663)]">
                            {formatMoney(rate.night_cents)}
                          </span>
                          <span className="block text-xs text-[var(--alo-muted,#5C6663)]">igual que la semana</span>
                        </>
                      )}
                    </span>
                  </span>
                  <span className="mt-3 block border-t border-[var(--alo-line,#E4E4DF)] pt-2 text-[13px] text-[var(--alo-muted,#5C6663)]">
                    {extras.length > 0 ? extras.map((e) => extraText(e)).join(" · ") : "Sin extras"}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-[var(--alo-ink,#1C2624)]">
                    {inUse(rate) ? (
                      appliesTo(rate)
                    ) : (
                      <span className="font-medium text-amber-700">Sin uso</span>
                    )}
                  </span>
                </>
              );
              return (
                <li
                  key={rate.id}
                  className="rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] shadow-sm"
                >
                  {href ? (
                    <Link
                      href={href}
                      aria-label={rate.name}
                      className="block p-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                    >
                      {cardContent}
                    </Link>
                  ) : (
                    <div className="p-4">{cardContent}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {ownPriceRooms.length > 0 && (
        <p className="text-sm text-[var(--alo-muted,#5C6663)]">
          Con precio propio (se cambia en la pestaña Habitaciones): {ownPriceRooms.map((r) => r.code).join(", ")}.
        </p>
      )}

      <h2 className="alo-display text-xl font-extrabold text-[var(--alo-ink,#1C2624)]">Para todo el hotel</h2>
      <div className="grid gap-3 lg:grid-cols-3">
        <section
          aria-labelledby="fin-de-semana"
          className="rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] p-5 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 id="fin-de-semana" className="text-base font-bold text-[var(--alo-ink,#1C2624)]">
                Días de fin de semana
              </h3>
              <p className="text-sm text-[var(--alo-muted,#5C6663)]">
                Noches de {weekendText}, para todo el hotel. Estadía con noches de los dos tipos:{" "}
                {MIXED_STAY_RULES.find((r) => r.value === weekend.rule)?.label.toLowerCase()}.
              </p>
            </div>
            {canEdit && (
              <Link
                href={lodgingHref(hotelId, { tab: "tarifas", cambiar: "finde" })}
                scroll={false}
                className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-[var(--alo-accent,#134E48)] underline-offset-2 hover:underline"
              >
                Cambiar
              </Link>
            )}
          </div>
        </section>

        <section
          aria-labelledby="menores"
          className="rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] p-5 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 id="menores" className="text-base font-bold text-[var(--alo-ink,#1C2624)]">
                Menores por edad
              </h3>
              <p className="text-sm text-[var(--alo-muted,#5C6663)]">
                {childBands.length > 0
                  ? childBandsSummary(childBands)
                  : "Sin tramos cargados: los menores no cambian el precio."}
              </p>
              <p className="text-xs text-[var(--alo-muted,#5C6663)]">
                Para todo el hotel. Las reservas ya hechas conservan su precio.
              </p>
            </div>
            {canEdit && (
              <Link
                href={lodgingHref(hotelId, { tab: "tarifas", cambiar: "menores" })}
                scroll={false}
                className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-[var(--alo-accent,#134E48)] underline-offset-2 hover:underline"
              >
                Cambiar
              </Link>
            )}
          </div>
        </section>

        <UsdAlertSection hotelId={hotelId} timezone={hotel.timezone} canEdit={canEdit} openPanel={changingDolar} />
      </div>

      {changingWeekend && (
        <SidePanel
          title="Días de fin de semana"
          subtitle={`Qué días cuentan como fin de semana · para todo el hotel`}
          closeHref={closeHref}
          submit={{ form: "weekend-settings", label: "Guardar fin de semana" }}
        >
          <form id="weekend-settings" action={setWeekendSettings} className="space-y-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <fieldset>
              <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">
                Noches de fin de semana (la noche que empieza ese día)
              </legend>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <label key={n} className="inline-flex min-h-11 items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      name="weekendNights"
                      value={n}
                      defaultChecked={weekend.weekendNights.includes(n)}
                    />
                    {NIGHT_LABELS[n]}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">
                Si la estadía tiene noches de semana y de fin de semana
              </legend>
              <div className="mt-1 space-y-1">
                {MIXED_STAY_RULES.map((r) => (
                  <label key={r.value} className="flex min-h-11 items-center gap-1.5 text-sm">
                    <input type="radio" name="mixedStayRule" value={r.value} defaultChecked={weekend.rule === r.value} />
                    {r.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </form>
        </SidePanel>
      )}

      {changingChildren && (
        <SidePanel
          title="Menores por edad"
          subtitle="Para todo el hotel"
          closeHref={closeHref}
          submit={{ form: "child-bands", label: "Guardar tramos de edad" }}
        >
          <form id="child-bands" action={setChildAgeBands} className="space-y-4">
            <input type="hidden" name="hotelId" value={hotelId} />
            <ChildBandsFields initial={childBands} />
            <p className="text-xs text-[var(--alo-muted,#5C6663)]">
              Para todo el hotel. Las reservas ya hechas conservan su precio.
            </p>
          </form>
        </SidePanel>
      )}

      {query.nuevo && canEdit && (
        <SidePanel title="Nueva tarifa" closeHref={closeHref} submit={{ form: "rate-new", label: "Crear tarifa" }}>
          <form id="rate-new" action={createRate} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <PanelGroup title="Precios">
              <RateFields
                weekendText={weekendText}
                maxOccupancy={null}
                existingNames={rates.map((r) => r.name)}
              />
            </PanelGroup>
          </form>
        </SidePanel>
      )}

      {editing && canEdit && (
        <SidePanel
          title={editing.name}
          subtitle={inUse(editing) ? appliesTo(editing) : "Sin uso"}
          closeHref={closeHref}
          submit={{ form: "rate-edit", label: "Guardar cambios" }}
          danger={
            inUse(editing) ? (
              <div>
                <button
                  type="button"
                  disabled
                  className="inline-flex min-h-11 cursor-not-allowed items-center rounded-lg border border-stone-200 px-3 text-sm font-medium text-stone-400"
                >
                  Archivar esta tarifa
                </button>
                <p className="mt-1 text-xs text-stone-600">
                  Está en uso en {categories.filter((c) => c.rate_id === editing.id).length}{" "}
                  {categories.filter((c) => c.rate_id === editing.id).length === 1 ? "tipo" : "tipos"} y{" "}
                  {roomsByRate.get(editing.id) ?? 0}{" "}
                  {(roomsByRate.get(editing.id) ?? 0) === 1 ? "habitación" : "habitaciones"}: asigná otra tarifa
                  antes
                </p>
              </div>
            ) : (
              <form action={archiveRate}>
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="rateId" value={editing.id} />
                <ConfirmSubmit
                  label="Archivar esta tarifa"
                  question={`¿Archivar «${editing.name}»? No se usa en ningún tipo ni habitación; las reservas hechas no cambian.`}
                  confirmLabel="Sí, archivar"
                />
              </form>
            )
          }
        >
          <form id="rate-edit" action={updateRate} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="rateId" value={editing.id} />
            <PanelGroup title="Precios">
              <RateFields rate={editing} weekendText={weekendText} maxOccupancy={maxOccupancyOf(editing)} />
              <p className="text-xs text-stone-500">
                Cambia el precio de todo lo que usa esta tarifa. Las reservas ya hechas conservan su precio.
              </p>
            </PanelGroup>
          </form>

          <PanelGroup title="Extras">
            {editingExtras.length === 0 ? (
              <p className="text-sm text-stone-600">
                Esta tarifa no tiene extras. Agregá servicios como el desayuno o la limpieza: se suman a las
                reservas nuevas como renglones aparte.
              </p>
            ) : (
              <ul className="space-y-2">
                {editingExtras.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-stone-700">
                      <span className="font-medium">{e.name}</span> · {formatMoney(e.amount_cents)} ·{" "}
                      {extraModeLabel(e.mode)}
                    </span>
                    <span className="flex items-center gap-2">
                      <Link
                        href={lodgingHref(hotelId, { tab: "tarifas", edit: editing.id, extra: e.id })}
                        scroll={false}
                        aria-label={`Editar extra ${e.name}`}
                        className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-brand-800 hover:underline"
                      >
                        Editar
                      </Link>
                      <form action={archiveRateExtra}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="rateId" value={editing.id} />
                        <input type="hidden" name="extraId" value={e.id} />
                        <ConfirmSubmit
                          label="Archivar"
                          question={`¿Archivar el extra «${e.name}»? Deja de sumarse a las reservas nuevas; las ya hechas conservan su precio.`}
                          confirmLabel="Sí, archivar"
                        />
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {editingExtra ? (
              <form key={editingExtra.id} action={updateRateExtra} className="space-y-3 border-t border-stone-200 pt-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="rateId" value={editing.id} />
                <input type="hidden" name="extraId" value={editingExtra.id} />
                <Field label="Nombre del extra" required>
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={80}
                    defaultValue={editingExtra.name}
                    className={inputClass}
                  />
                </Field>
                <Field label="Importe ($)" required>
                  <input
                    name="amountPesos"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    defaultValue={editingExtra.amount_cents / 100}
                    className={inputClass}
                  />
                </Field>
                <Field label="Modo" required>
                  <select name="mode" defaultValue={editingExtra.mode} className={inputClass}>
                    <option value="per_stay">Por estadía (una vez)</option>
                    <option value="per_night">Por noche</option>
                  </select>
                </Field>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={primaryActionClass}>
                    Guardar extra
                  </button>
                  <Link
                    href={lodgingHref(hotelId, { tab: "tarifas", edit: editing.id })}
                    scroll={false}
                    className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm text-stone-600 hover:bg-stone-100"
                  >
                    Cancelar
                  </Link>
                </div>
              </form>
            ) : (
              <form key="nuevo" action={createRateExtra} className="space-y-3 border-t border-stone-200 pt-3">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="rateId" value={editing.id} />
                <Field label="Nombre del extra" required>
                  <input name="name" required minLength={2} maxLength={80} className={inputClass} />
                </Field>
                <Field label="Importe ($)" required>
                  <input name="amountPesos" type="number" min="0" step="0.01" required className={inputClass} />
                </Field>
                <Field label="Modo" required>
                  <select name="mode" defaultValue="per_stay" className={inputClass}>
                    <option value="per_stay">Por estadía (una vez)</option>
                    <option value="per_night">Por noche</option>
                  </select>
                </Field>
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-medium hover:bg-stone-100"
                >
                  Agregar extra
                </button>
              </form>
            )}
            <p className="text-xs text-stone-500">
              Los extras no reciben el descuento de las promos. Las reservas ya hechas conservan su precio.
            </p>
          </PanelGroup>

          <PanelGroup title="Aplicar esta tarifa a…">
            <RateAssignForm
              hotelId={hotelId}
              rateId={editing.id}
              rateName={editing.name}
              categories={categoryItems}
              rooms={roomItems}
            />
          </PanelGroup>

          <PanelGroup title="Aviso por dólar (opcional)">
            <form action={setRateReferenceUsd} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="rateId" value={editing.id} />
              <label className="text-xs text-stone-600">
                Precio de referencia en dólares
                <input
                  name="referenceUsd"
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="US$"
                  defaultValue={usdByRate.get(editing.id) != null ? usdByRate.get(editing.id)! / 100 : ""}
                  aria-label={`Referencia en dólares de ${editing.name}`}
                  className={`${inputClass} mt-1 w-36`}
                />
              </label>
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-medium hover:bg-stone-100"
              >
                Guardar referencia
              </button>
            </form>
            <form action={deriveRateReferenceUsd} className="mt-2">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="rateId" value={editing.id} />
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-medium hover:bg-stone-100"
              >
                Usar el precio actual como referencia
              </button>
            </form>
            <p className="text-xs text-stone-500">
              Solo avisa cuando {formatMoney(editing.night_cents)} por noche queda lejos de esta referencia;
              nunca cambia precios.
            </p>
          </PanelGroup>
        </SidePanel>
      )}

      {canEdit && !panelOpen && !changingWeekend && !changingChildren && !changingDolar && (
        <ActionBar className="sm:hidden">
          <Link
            href={lodgingHref(hotelId, { tab: "tarifas", nuevo: "1" })}
            scroll={false}
            className="flex min-h-[var(--alo-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--alo-radius-btn-lg,16px)] bg-[var(--alo-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nueva tarifa
          </Link>
        </ActionBar>
      )}
    </>
  );
}
