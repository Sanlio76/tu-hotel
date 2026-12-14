import Link from "next/link";

import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { primaryActionClass } from "@/components/ui/page-template";
import { SearchSelect } from "@/components/ui/search-select";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";

import { createCategory, updateCategory } from "./actions";
import { loadLodgingBase, rateLabel, type CategoryRow } from "./lodging-data";
import { lodgingHref, type LodgingParams } from "./lodging-url";
import { RoomPhotoInput } from "./photo-input";

function people(c: Pick<CategoryRow, "default_occupancy" | "max_occupancy">): string {
  return c.default_occupancy === c.max_occupancy
    ? `${c.max_occupancy} ${c.max_occupancy === 1 ? "persona" : "personas"}`
    : `${c.default_occupancy}–${c.max_occupancy} personas`;
}

/** Campos «Personas, desde / hasta» (reemplazan «Ocupación» y «Máximo»). */
function PeopleFields({ from, to }: { from: number; to: number }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium text-stone-700">Personas, desde / hasta</legend>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs text-stone-600">
          Desde
          <input
            name="defaultOccupancy"
            type="number"
            min="1"
            required
            defaultValue={from}
            className={`${inputClass} mt-1`}
          />
        </label>
        <label className="text-xs text-stone-600">
          Hasta
          <input
            name="maxOccupancy"
            type="number"
            min="1"
            required
            defaultValue={to}
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>
      <p className="text-xs text-stone-500">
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

  const { supabase, categories, rateById, rateOptions, tonightText } = await loadLodgingBase(hotel);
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
                    className="h-36 w-full rounded-t-2xl object-cover"
                  />
                ) : (
                  <div className="flex h-36 w-full items-center justify-center rounded-t-2xl bg-[#F6F3EC] text-sm text-stone-400">
                    Sin foto
                  </div>
                )}
                <div className="space-y-1 p-4">
                  <p className="font-brand text-lg font-bold text-[#1C2624]">{category.name}</p>
                  <p className="text-sm text-stone-600">
                    {people(category)} · {roomCount} {roomCount === 1 ? "habitación" : "habitaciones"}
                  </p>
                  <p className="text-sm font-medium text-[#1C2624]" data-testid="category-charge">
                    {rate ? `${tonightText(rate)}: ${rateLabel(rate.name)}` : "Sin tarifa"}
                  </p>
                  {category.status !== "active" && <p className="text-xs text-stone-500">Inactivo</p>}
                </div>
              </>
            );
            return (
              <li key={category.id} className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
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
        <SidePanel title="Nuevo tipo de habitación" closeHref={closeHref}>
          <form action={createCategory} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <PanelGroup title="Datos">
              <Field label="Nombre" required>
                <input name="name" required placeholder="Ej. Doble" className={inputClass} />
              </Field>
              <Field label="Código corto" required help="Minúsculas y guiones, sin espacios (ej. doble). Se usa en la web.">
                <input name="code" required pattern="[a-z0-9][a-z0-9-]{1,62}" className={`${inputClass} font-mono`} />
              </Field>
              <PeopleFields from={1} to={2} />
            </PanelGroup>
            <PanelGroup title="Cuánto cobra por noche">
              <p className="text-xs text-stone-500">
                Se crea su tarifa con este precio; después se cambia en la pestaña Tarifas.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium text-stone-700">
                  Precio por noche ($)
                  <input name="basePricePesos" type="number" min="0" step="0.01" required className={`${inputClass} mt-1`} />
                </label>
                <label className="text-xs font-medium text-stone-700">
                  Persona extra ($)
                  <input
                    name="extraGuestPesos"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue="0"
                    className={`${inputClass} mt-1`}
                  />
                </label>
              </div>
              <p className="text-xs text-stone-500">Persona extra en 0 = paga lo mismo que la noche.</p>
            </PanelGroup>
            <PanelGroup title="Foto (opcional)">
              <RoomPhotoInput hotelId={hotelId} />
            </PanelGroup>
            <button type="submit" className={`${primaryActionClass} w-full`}>
              Crear tipo
            </button>
          </form>
        </SidePanel>
      )}

      {editing && canEdit && (
        <SidePanel
          title={editing.name}
          subtitle={`${people(editing)} · ${roomsByType.get(editing.id) ?? 0} habitaciones`}
          closeHref={closeHref}
          footer={
            <button type="submit" form="type-edit" className={`${primaryActionClass} w-full`}>
              Guardar cambios
            </button>
          }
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
                    <p className="text-sm font-medium text-[#1C2624]" data-testid="category-panel-charge">
                      {rate ? `${tonightText(rate)}: ${rateLabel(rate.name)}.` : "Sin tarifa."}
                      {rate && rate.extra_guest_cents > 0 ? ` Persona extra ${formatMoney(rate.extra_guest_cents)}.` : ""}
                    </p>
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
              <RoomPhotoInput hotelId={hotelId} defaultValue={editing.photo_url} />
            </PanelGroup>
          </form>
        </SidePanel>
      )}
    </>
  );
}
