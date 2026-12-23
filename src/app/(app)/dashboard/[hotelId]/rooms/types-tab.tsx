import Link from "next/link";

import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { can } from "@/lib/permissions";
import { ActionBar } from "@/components/ui/action-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { SearchSelect } from "@/components/ui/search-select";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";

import { createCategory, updateCategory } from "./actions";
import { loadLodgingBase, rateLabel, type CategoryRow } from "./lodging-data";
import { lodgingHref, type LodgingParams } from "./lodging-url";
import { RoomPhotoInput } from "./photo-input";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

function people(c: Pick<CategoryRow, "default_occupancy" | "max_occupancy">): string {
  return c.default_occupancy === c.max_occupancy
    ? `${c.max_occupancy} ${c.max_occupancy === 1 ? "persona" : "personas"}`
    : `${c.default_occupancy}–${c.max_occupancy} personas`;
}

/** Campos «Personas, desde / hasta» (reemplazan «Ocupación» y «Máximo»). */
function PeopleFields({ from, to }: { from: number; to: number }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-bold text-[var(--alo-ink,#1C2624)]">Personas, desde / hasta</legend>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
          Desde
          <input
            name="defaultOccupancy"
            type="number"
            min="1"
            required
            defaultValue={from}
            className={inputClass}
          />
        </label>
        <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
          Hasta
          <input
            name="maxOccupancy"
            type="number"
            min="1"
            required
            defaultValue={to}
            className={inputClass}
          />
        </label>
      </div>
      <p className="text-xs text-[var(--alo-muted,#5C6663)]">
        Cuántas personas entran en este tipo: lo habitual y el máximo que admite. La persona extra se cobra desde la segunda.
      </p>
    </fieldset>
  );
}

/**
 * Pestaña Tipos: tarjetas con foto, personas, habitaciones y precio; panel
 * lateral para crear o editar. El monto de la tarifa se ve y se cambia en la
 * pestaña Tarifas (Paquete 20): acá se elige qué tarifa usa el tipo.
 */
export async function TypesTab({ hotel, query }: { hotel: HotelAccess; query: LodgingParams }) {
  const hotelId = hotel.hotelId;
  const canCreate = can(hotel.permissions, "rooms", "create");
  const canEdit = can(hotel.permissions, "rooms", "edit");
  const canPickRate = canEdit && can(hotel.permissions, "rates", "view");
  const canSeeRates = can(hotel.permissions, "rates", "view");

  const { supabase, categories, rateById, rateOptions, tonight } = await loadLodgingBase(hotel);
  const { data: roomData } = await supabase.from("rooms").select("category_id, status").eq("hotel_id", hotelId);
  const roomsByType = new Map<string, number>();
  for (const room of (roomData ?? []) as Array<{ category_id: string | null; status: string }>) {
    if (room.category_id && room.status === "active") {
      roomsByType.set(room.category_id, (roomsByType.get(room.category_id) ?? 0) + 1);
    }
  }

  const closeHref = lodgingHref(hotelId, { tab: "tipos" });
  const editing = query.edit ? categories.find((c) => c.id === query.edit) : undefined;

  return (
    <>
      {categories.length === 0 ? (
        <EmptyState title="Todavía no hay tipos de habitación" description="Creá el primero con «+ Nuevo tipo»." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {categories.map((category) => {
            const rate = category.rate_id ? rateById.get(category.rate_id) : undefined;
            const roomCount = roomsByType.get(category.id) ?? 0;
            const card = (
              <>
                {category.photo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={category.photo_url}
                    alt={`Foto de ${category.name}`}
                    className="h-44 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-44 w-full items-center justify-center bg-[#F6F3EC] text-sm text-[var(--alo-muted,#5C6663)]">
                    Sin foto
                  </div>
                )}
                <div className="space-y-1 p-4">
                  <p className="flex items-center justify-between gap-2">
                    <span className="alo-display text-xl font-extrabold text-[var(--alo-ink,#1C2624)]">
                      {category.name}
                    </span>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--alo-muted,#5C6663)]">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </p>
                  <p className="text-sm text-[var(--alo-muted,#5C6663)]">
                    {people(category)} · {roomCount} {roomCount === 1 ? "habitación" : "habitaciones"}
                  </p>
                  <div
                    className="flex items-end justify-between gap-3 border-t border-[var(--alo-line,#E4E4DF)] pt-3"
                    data-testid="category-charge"
                  >
                    <span className="text-sm text-[var(--alo-muted,#5C6663)]">
                      {rate
                        ? `Hoy cobra${tonight(rate).weekend ? " (fin de semana)" : ""} · ${rateLabel(rate.name)}`
                        : "Sin tarifa"}
                    </span>
                    {rate && (
                      <span className="shrink-0 text-xl font-extrabold tabular-nums text-[var(--alo-ink,#1C2624)]">
                        {formatMoney(tonight(rate).cents)}
                      </span>
                    )}
                  </div>
                  {category.status !== "active" && <p className="text-xs text-stone-500">Inactivo</p>}
                </div>
              </>
            );
            return (
              <li
                key={category.id}
                className="overflow-hidden rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] shadow-sm"
              >
                {canEdit ? (
                  <Link
                    href={lodgingHref(hotelId, { tab: "tipos", edit: category.id })}
                    scroll={false}
                    aria-label={`Tipo ${category.name}`}
                    className="block outline-none hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-brand-800"
                  >
                    {card}
                  </Link>
                ) : (
                  card
                )}
              </li>
            );
          })}
        </ul>
      )}

      {query.nuevo && canCreate && (
        <SidePanel title="Nuevo tipo de habitación" subtitle="Se crea con su tarifa" closeHref={closeHref} submit={{ form: "type-new", label: "Crear tipo" }}>
          <form id="type-new" action={createCategory} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <PanelGroup title="Datos">
              <Field label="Nombre" required>
                <input name="name" required placeholder="Ej. Doble" className={inputClass} />
              </Field>
              <Field label="Código corto" required help="Minúsculas y guiones, sin espacios (ej. doble). Se usa en la web.">
                <input name="code" required pattern="[a-z0-9][a-z0-9-]{1,62}" placeholder="Ej. doble" className={`${inputClass} font-mono`} />
              </Field>
              <PeopleFields from={1} to={2} />
            </PanelGroup>
            <PanelGroup title="Cuánto cobra por noche">
              <p className="text-xs text-[var(--alo-muted,#5C6663)]">
                Se crea su tarifa con este precio; después se cambia en la pestaña Tarifas.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
                  Precio por noche ($)
                  <input name="basePricePesos" type="number" min="0" step="0.01" required className={inputClass} />
                </label>
                <label className="text-xs font-bold text-[var(--alo-ink,#1C2624)]">
                  Persona extra ($)
                  <input
                    name="extraGuestPesos"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue="0"
                    className={inputClass}
                  />
                </label>
              </div>
              <p className="text-xs text-[var(--alo-muted,#5C6663)]">Persona extra en 0 = paga lo mismo que la noche.</p>
            </PanelGroup>
            <PanelGroup title="Foto (opcional)">
              <RoomPhotoInput hotelId={hotelId} layout="panel" />
              <p className="text-xs text-[var(--alo-muted,#5C6663)]">Es la foto que ve el huésped en la web.</p>
            </PanelGroup>
          </form>
        </SidePanel>
      )}

      {editing && canEdit && (
        <SidePanel
          title={editing.name}
          subtitle={`${people(editing)} · ${roomsByType.get(editing.id) ?? 0} ${
            (roomsByType.get(editing.id) ?? 0) === 1 ? "habitación" : "habitaciones"
          }`}
          closeHref={closeHref}
          submit={{ form: "type-edit", label: "Guardar cambios" }}
        >
          <form id="type-edit" action={updateCategory} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="categoryId" value={editing.id} />
            <PanelGroup title="Datos">
              <Field label="Nombre" required>
                <input name="name" required defaultValue={editing.name} className={inputClass} />
              </Field>
              <PeopleFields from={editing.default_occupancy} to={editing.max_occupancy} />
            </PanelGroup>
            <PanelGroup title="Tarifa">
              {(() => {
                const rate = editing.rate_id ? rateById.get(editing.rate_id) : undefined;
                return (
                  <>
                    {canPickRate ? (
                      <Field label="Tarifa del tipo" help="Un tipo siempre tiene tarifa. Las reservas ya hechas conservan su precio.">
                        <SearchSelect
                          name="rateId"
                          defaultValue={editing.rate_id ?? ""}
                          placeholder="Elegí una tarifa"
                          aria-label={`Tarifa del tipo ${editing.name}`}
                          options={rateOptions}
                        />
                      </Field>
                    ) : (
                      <p className="text-sm text-stone-700">Tarifa: {rate?.name ?? "—"}.</p>
                    )}
                    {rate ? (
                      <p
                        className="rounded-[var(--alo-radius-btn-lg,16px)] bg-[var(--alo-accent-soft,#E7EFED)] p-4"
                        data-testid="category-panel-charge"
                      >
                        <span className="block text-xs text-[var(--alo-muted,#5C6663)]">
                          Hoy cobra por noche{tonight(rate).weekend ? " (fin de semana)" : ""}: {rateLabel(rate.name)}.
                        </span>
                        <span className="alo-display block text-2xl font-extrabold text-[var(--alo-accent,#134E48)]">
                          {formatMoney(tonight(rate).cents)}
                        </span>
                        {rate.extra_guest_cents > 0 && (
                          <span className="block text-sm text-[var(--alo-muted,#5C6663)]">
                            Persona extra {formatMoney(rate.extra_guest_cents)}.
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="text-sm font-medium text-[#1C2624]" data-testid="category-panel-charge">
                        Sin tarifa.
                      </p>
                    )}
                    {canSeeRates && rate && (
                      <Link
                        href={lodgingHref(hotelId, { tab: "tarifas", edit: rate.id })}
                        className="inline-flex min-h-11 items-center text-sm font-medium text-brand-800 underline"
                      >
                        Cambiar el monto en la pestaña Tarifas →
                      </Link>
                    )}
                  </>
                );
              })()}
            </PanelGroup>
            <PanelGroup title="Foto (opcional)">
              <RoomPhotoInput hotelId={hotelId} defaultValue={editing.photo_url} layout="panel" />
              <p className="text-xs text-[var(--alo-muted,#5C6663)]">Es la foto que ve el huésped en la web.</p>
            </PanelGroup>
          </form>
        </SidePanel>
      )}

      {canCreate && !query.nuevo && !editing && (
        <ActionBar className="sm:hidden">
          <Link
            href={lodgingHref(hotelId, { tab: "tipos", nuevo: "1" })}
            scroll={false}
            className="flex min-h-[var(--alo-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--alo-radius-btn-lg,16px)] bg-[var(--alo-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nuevo tipo
          </Link>
        </ActionBar>
      )}
    </>
  );
}
