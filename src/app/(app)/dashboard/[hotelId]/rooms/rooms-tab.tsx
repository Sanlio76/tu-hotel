import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { can } from "@/lib/permissions";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, inputClass } from "@/components/ui/field";
import { FilterTable } from "@/components/ui/filter-table";
import { primaryActionClass } from "@/components/ui/page-template";
import { SearchSelect } from "@/components/ui/search-select";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";

import { MAX_ROOMS_PER_RANGE } from "@/lib/room-range";

import { createRoom, createRoomRange, setRoomStatus, updateRoom } from "./actions";
import { loadLodgingBase, rateLabel } from "./lodging-data";
import { lodgingHref, type LodgingParams } from "./lodging-url";
import { RoomPhotoInput } from "./photo-input";
import { RoomPriceMode, type RoomPriceModeValue } from "./room-price-mode";

type RoomRow = {
  id: string;
  code: string;
  floor: string | null;
  status: string;
  category_id: string | null;
  rate_id: string | null;
  base_price_cents: number | null;
  extra_guest_cents: number | null;
  photo_url: string | null;
};

type RoomPrice = {
  room_id: string;
  night_cents: number;
  extra_guest_cents: number;
  weekend_night_cents: number;
  rate_id: string | null;
  rate_name: string | null;
  source: "room" | "room_rate" | "category_rate" | "none";
};

const STATUS_LABEL: Record<string, string> = {
  active: "Activa",
  inactive: "Dada de baja",
  maintenance: "Mantenimiento",
};

const PAGE_SIZE = 50;

/** Pestaña Habitaciones: tabla con buscador y chips por tipo; panel lateral para crear o editar. */
export async function RoomsTab({ hotel, query }: { hotel: HotelAccess; query: LodgingParams }) {
  const hotelId = hotel.hotelId;
  const canCreate = can(hotel.permissions, "rooms", "create");
  const canEdit = can(hotel.permissions, "rooms", "edit");
  const canEditRates = can(hotel.permissions, "rates", "edit");
  // Elegir una tarifa ya creada: editar habitaciones + ver tarifas (D-203).
  const canPickRate = canEdit && can(hotel.permissions, "rates", "view");

  const base = await loadLodgingBase(hotel);
  const { supabase, categories, categoryById, rateById, rateOptions, tonightText } = base;

  const q = sanitizeIlike(query.q ?? "");
  const tipo = categories.some((c) => c.id === query.tipo) ? query.tipo : undefined;
  const pagination = parsePagination(query, PAGE_SIZE);
  const filtered = <T,>(builder: T): T => {
    let next = builder as unknown as {
      eq: (c: string, v: string) => typeof next;
      or: (f: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId);
    if (tipo) next = next.eq("category_id", tipo);
    if (q) next = next.or(`code.ilike.%${q}%,floor.ilike.%${q}%`);
    return next as T;
  };
  const [{ data: roomData, count }, { data: priceRows }] = await Promise.all([
    filtered(
      supabase
        .from("rooms")
        .select("id, code, floor, status, category_id, rate_id, base_price_cents, extra_guest_cents, photo_url", {
          count: "exact",
        }),
    )
      .order("sort_order", { ascending: true })
      .order("code", { ascending: true })
      .range(pagination.from, pagination.to - 1),
    supabase.rpc("hotel_room_prices", { p_hotel_id: hotelId }),
  ]);
  const rooms = (roomData ?? []) as RoomRow[];
  const total = count ?? 0;
  const totalPages = totalPagesFor(total, PAGE_SIZE);
  const priceByRoom = new Map(((priceRows ?? []) as RoomPrice[]).map((p) => [p.room_id, p]));

  const keep = { tab: "habitaciones", q: query.q, tipo };
  const hrefWith = (extra: Partial<LodgingParams>) => lodgingHref(hotelId, { ...keep, ...extra });

  /** Tarifa del tipo de una habitación (la que cobra si no tiene otra). */
  const typeRate = (room: Pick<RoomRow, "category_id">) => {
    const category = room.category_id ? categoryById.get(room.category_id) : undefined;
    return category?.rate_id ? rateById.get(category.rate_id) : undefined;
  };
  const typeRateText = (room: Pick<RoomRow, "category_id">) => {
    const rate = typeRate(room);
    return rate ? `${formatMoney(rate.night_cents)} por noche, ${rateLabel(rate.name)}` : "Sin tipo o sin tarifa";
  };

  const editing = query.edit ? rooms.find((r) => r.id === query.edit) ?? (await loadRoom(query.edit)) : null;
  async function loadRoom(id: string): Promise<RoomRow | null> {
    const { data } = await supabase
      .from("rooms")
      .select("id, code, floor, status, category_id, rate_id, base_price_cents, extra_guest_cents, photo_url")
      .eq("hotel_id", hotelId)
      .eq("id", id)
      .maybeSingle();
    return (data as RoomRow | null) ?? null;
  }

  const categoryOptions = categories
    .filter((c) => c.status === "active")
    .map((c) => ({ value: c.id, label: c.name, keywords: c.name }));

  return (
    <>
      <FilterTable
        rows={rooms}
        rowKey={(room) => room.id}
        rowHref={canEdit ? (room) => hrefWith({ edit: room.id, page: query.page }) : undefined}
        rowLabel={(room) => `Habitación ${room.code}`}
        search={{
          name: "q",
          value: query.q ?? "",
          placeholder: "Buscar por código o piso…",
          label: "Buscar habitaciones por código o piso",
          keep: { tab: "habitaciones", tipo },
        }}
        chips={[
          { label: "Todas", href: lodgingHref(hotelId, { tab: "habitaciones", q: query.q }), active: !tipo },
          ...categories.map((c) => ({
            label: c.name,
            href: lodgingHref(hotelId, { tab: "habitaciones", q: query.q, tipo: c.id }),
            active: tipo === c.id,
          })),
        ]}
        columns={[
          {
            key: "code",
            label: "Habitación",
            render: (room) => <span className="font-semibold text-[#1C2624]">{room.code}</span>,
          },
          {
            key: "type",
            label: "Tipo",
            render: (room) =>
              room.category_id ? (
                categoryById.get(room.category_id)?.name ?? "—"
              ) : (
                <span className="text-stone-400">Sin tipo</span>
              ),
          },
          { key: "floor", label: "Piso", render: (room) => room.floor ?? <span className="text-stone-400">—</span> },
          {
            key: "price",
            label: "Precio por noche",
            render: (room) => {
              const price = priceByRoom.get(room.id);
              if (!price || price.source === "none") return <span className="text-stone-400">Sin precio</span>;
              return (
                <span data-testid="room-price">
                  {formatMoney(price.night_cents)}{" "}
                  <span className="text-xs text-stone-400">
                    {price.source === "room"
                      ? "precio propio"
                      : price.source === "room_rate"
                        ? rateLabel(price.rate_name)
                        : "del tipo"}
                  </span>
                </span>
              );
            },
          },
          {
            key: "status",
            label: "Estado",
            render: (room) => (
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  room.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"
                }`}
              >
                {STATUS_LABEL[room.status] ?? room.status}
              </span>
            ),
          },
        ]}
        empty={
          <EmptyState
            title={query.q || tipo ? "Sin coincidencias" : "Todavía no hay habitaciones"}
            description={
              query.q || tipo
                ? "Probá con otro código o piso, o elegí «Todas»."
                : "Creá la primera con «+ Nueva habitación»."
            }
          />
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-stone-500">
            <span>
              {total} {total === 1 ? "habitación" : "habitaciones"}
              {totalPages > 1 ? ` · página ${pagination.page} de ${totalPages}` : ""}
            </span>
            {totalPages > 1 && (
              <span className="flex gap-2">
                {pagination.page > 1 && (
                  <a className="underline" href={hrefWith({ page: String(pagination.page - 1) })}>
                    ← Anterior
                  </a>
                )}
                {pagination.page < totalPages && (
                  <a className="underline" href={hrefWith({ page: String(pagination.page + 1) })}>
                    Siguiente →
                  </a>
                )}
              </span>
            )}
          </div>
        }
      />

      {canCreate && (
        <p className="mt-3 text-sm text-stone-600">
          ¿Muchas habitaciones iguales?{" "}
          <a href={hrefWith({ varias: "1" })} className="font-medium text-[#1C2624] underline underline-offset-2">
            Cargar varias a la vez
          </a>
        </p>
      )}

      {query.varias && canCreate && (
        <SidePanel title="Cargar varias habitaciones" closeHref={hrefWith({})}>
          <form id="room-range" action={createRoomRange} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <PanelGroup title="Números">
              <p className="text-sm text-stone-600">
                Se crea una habitación por cada número, del primero al último (hasta {MAX_ROOMS_PER_RANGE} por vez).
                Si alguna ya existe, no se crea ninguna y te decimos cuál.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Desde" required>
                  <input name="from" required inputMode="numeric" pattern="[0-9]+" placeholder="Ej. 101" className={inputClass} />
                </Field>
                <Field label="Hasta" required>
                  <input name="to" required inputMode="numeric" pattern="[0-9]+" placeholder="Ej. 110" className={inputClass} />
                </Field>
              </div>
            </PanelGroup>
            <PanelGroup title="Datos comunes">
              <Field label="Piso (opcional)">
                <input name="floor" className={inputClass} />
              </Field>
              <Field label="Tipo de habitación" help="Todas cobran el precio de su tipo; después podés cambiar cada una.">
                <SearchSelect
                  name="categoryId"
                  allowEmpty
                  emptyLabel="Sin tipo"
                  placeholder="Sin tipo"
                  aria-label="Tipo de las habitaciones nuevas"
                  options={categoryOptions}
                />
              </Field>
            </PanelGroup>
            <button type="submit" className={`${primaryActionClass} w-full`}>
              Crear habitaciones
            </button>
          </form>
        </SidePanel>
      )}

      {query.nuevo && canCreate && (
        <SidePanel title="Nueva habitación" closeHref={hrefWith({})}>
          <form id="room-new" action={createRoom} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <PanelGroup title="Datos">
              <Field label="Código o nombre" required>
                <input name="code" required placeholder="Ej. 101" className={inputClass} />
              </Field>
              <Field label="Piso (opcional)">
                <input name="floor" className={inputClass} />
              </Field>
              <Field label="Tipo de habitación" help="Cobra el precio de su tipo; después podés elegir otra tarifa o un precio propio.">
                <SearchSelect
                  name="categoryId"
                  allowEmpty
                  emptyLabel="Sin tipo"
                  placeholder="Sin tipo"
                  aria-label="Tipo de la habitación nueva"
                  options={categoryOptions}
                />
              </Field>
            </PanelGroup>
            <button type="submit" className={`${primaryActionClass} w-full`}>
              Crear habitación
            </button>
          </form>
        </SidePanel>
      )}

      {editing && canEdit && (
        <SidePanel
          title={`Habitación ${editing.code}`}
          subtitle={STATUS_LABEL[editing.status] ?? editing.status}
          closeHref={hrefWith({ page: query.page })}
          footer={
            <>
              <button type="submit" form="room-edit" className={`${primaryActionClass} w-full`}>
                Guardar cambios
              </button>
              {editing.status !== "maintenance" && (
                <form action={setRoomStatus} className="border-t border-stone-200 pt-3">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="roomId" value={editing.id} />
                  <input type="hidden" name="status" value={editing.status === "active" ? "inactive" : "active"} />
                  {editing.status === "active" ? (
                    <ConfirmSubmit
                      label="Dar de baja esta habitación"
                      question={`¿Dar de baja la habitación ${editing.code}? No se podrá reservar; sus reservas e historial se conservan y se puede reactivar.`}
                      confirmLabel="Sí, dar de baja"
                    />
                  ) : (
                    <button type="submit" className="inline-flex min-h-11 items-center text-sm font-medium text-brand-800 hover:underline">
                      Reactivar esta habitación
                    </button>
                  )}
                </form>
              )}
            </>
          }
        >
          <form id="room-edit" action={updateRoom} className="space-y-6">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="roomId" value={editing.id} />
            <PanelGroup title="Datos">
              <Field label="Código o nombre" required>
                <input name="code" required defaultValue={editing.code} className={inputClass} />
              </Field>
              <Field label="Piso (opcional)">
                <input name="floor" defaultValue={editing.floor ?? ""} className={inputClass} />
              </Field>
              <Field label="Tipo de habitación">
                <SearchSelect
                  name="categoryId"
                  allowEmpty
                  emptyLabel="Sin tipo"
                  placeholder="Sin tipo"
                  defaultValue={editing.category_id ?? ""}
                  aria-label={`Tipo de la habitación ${editing.code}`}
                  options={categories.map((c) => ({ value: c.id, label: c.name, keywords: c.name }))}
                />
              </Field>
            </PanelGroup>

            <PanelGroup title="Cuánto cobra por noche">
              <RoomPriceMode
                roomCode={editing.code}
                initialMode={roomPriceMode(editing)}
                rateId={editing.rate_id}
                basePesos={editing.base_price_cents !== null ? String(editing.base_price_cents / 100) : ""}
                extraPesos={editing.extra_guest_cents !== null ? String(editing.extra_guest_cents / 100) : ""}
                rateOptions={rateOptions}
                typeRateText={typeRateText(editing)}
                canPickRate={canPickRate}
                canEditRates={canEditRates}
              />
              {(() => {
                const price = priceByRoom.get(editing.id);
                if (!price || price.source === "none") {
                  return <p className="text-sm text-stone-500">Hoy no tiene precio: elegí un tipo o una tarifa.</p>;
                }
                return (
                  <p className="text-sm font-medium text-[#1C2624]" data-testid="room-charge">
                    {tonightText(price)}:{" "}
                    {price.source === "room"
                      ? "precio propio de esta habitación"
                      : price.source === "room_rate"
                        ? rateLabel(price.rate_name)
                        : `${rateLabel(price.rate_name)}, la de su tipo`}
                    .
                  </p>
                );
              })()}
            </PanelGroup>

            <PanelGroup title="Foto (opcional)">
              <RoomPhotoInput
                hotelId={hotelId}
                defaultValue={editing.photo_url}
                label={`Foto de la habitación ${editing.code} (opcional)`}
              />
              <p className="text-xs text-stone-500">
                Para el equipo. En la web, el huésped ve la foto del tipo de habitación.
              </p>
            </PanelGroup>
          </form>
        </SidePanel>
      )}
    </>
  );
}

function roomPriceMode(room: Pick<RoomRow, "base_price_cents" | "rate_id">): RoomPriceModeValue {
  if (room.base_price_cents !== null) return "own";
  if (room.rate_id) return "rate";
  return "type";
}
