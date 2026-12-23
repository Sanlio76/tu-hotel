import Link from "next/link";

import type { HotelAccess } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { can } from "@/lib/permissions";
import { ActionBar } from "@/components/ui/action-bar";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { RoomNumber } from "@/components/ui/room-number";
import { SearchSelect } from "@/components/ui/search-select";
import { PanelGroup, SidePanel } from "@/components/ui/side-panel";

import { MAX_ROOMS_PER_RANGE } from "@/lib/room-range";

import { createRoom, createRoomRange, setRoomStatus, updateRoom } from "./actions";
import { loadLodgingBase, rateLabel } from "./lodging-data";
import { lodgingHref, type LodgingParams } from "./lodging-url";
import { RoomPhotoInput } from "./photo-input";
import { RoomPriceMode, type RoomPriceModeValue } from "./room-price-mode";

const inputClass =
  "mt-1 block min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 py-2 text-sm text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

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
      <form role="search" action={hrefWith({})} method="get" className="flex items-center gap-2">
        <input type="hidden" name="tab" value="habitaciones" />
        {tipo && <input type="hidden" name="tipo" value={tipo} />}
        <label className="sr-only" htmlFor="rooms-search">
          Buscar habitaciones por código o piso
        </label>
        <input
          id="rooms-search"
          type="search"
          name="q"
          defaultValue={query.q ?? ""}
          placeholder="Código o piso"
          aria-label="Buscar habitaciones por código o piso"
          autoComplete="off"
          className="min-h-[var(--alo-control-h,44px)] w-full rounded-[var(--alo-radius-btn,12px)] border border-[var(--alo-line,#E4E4DF)] bg-white px-3 text-base text-[var(--alo-ink,#1C2624)] outline-none focus:border-[var(--alo-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20 sm:max-w-sm sm:text-sm"
        />
        <button type="submit" className="sr-only">
          Buscar
        </button>
      </form>

      <nav aria-label="Filtros" className="flex flex-wrap gap-2">
        {[
          { label: "Todas", href: lodgingHref(hotelId, { tab: "habitaciones", q: query.q }), active: !tipo },
          ...categories.map((c) => ({
            label: c.name,
            href: lodgingHref(hotelId, { tab: "habitaciones", q: query.q, tipo: c.id }),
            active: tipo === c.id,
          })),
        ].map((chip) => (
          <Link
            key={chip.label}
            href={chip.href}
            scroll={false}
            aria-current={chip.active ? "true" : undefined}
            className={`inline-flex min-h-[var(--alo-control-h,44px)] items-center rounded-full px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
              chip.active
                ? "bg-[var(--alo-accent,#134E48)] text-white"
                : "border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] text-[var(--alo-ink,#1C2624)] hover:bg-[var(--alo-accent-soft,#E7EFED)]"
            }`}
          >
            {chip.label}
          </Link>
        ))}
      </nav>

      {rooms.length === 0 ? (
        <EmptyState
          title={query.q || tipo ? "Sin coincidencias" : "Todavía no hay habitaciones"}
          description={
            query.q || tipo
              ? "Probá con otro código o piso, o elegí «Todas»."
              : "Creá la primera con «+ Nueva habitación»."
          }
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] shadow-sm sm:block">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left text-[11px] font-bold tracking-wider text-[var(--alo-muted,#5C6663)] uppercase">
                  <th className="px-4 py-2.5">Hab.</th>
                  <th className="px-4 py-2.5">Tipo</th>
                  <th className="px-4 py-2.5">Piso</th>
                  <th className="px-4 py-2.5">Precio por noche</th>
                  <th className="px-4 py-2.5">Estado</th>
                  <th className="px-4 py-2.5">
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--alo-line,#E4E4DF)]">
                {rooms.map((room) => {
                  const price = priceByRoom.get(room.id);
                  const href = canEdit ? hrefWith({ edit: room.id, page: query.page }) : undefined;
                  const priceSuffix =
                    price && price.source !== "none"
                      ? price.source === "room"
                        ? "precio propio"
                        : price.source === "room_rate"
                          ? rateLabel(price.rate_name)
                          : "del tipo"
                      : null;
                  const cell = (content: React.ReactNode, index: number) =>
                    href ? (
                      <Link
                        href={href}
                        aria-label={index === 0 ? `Habitación ${room.code}` : undefined}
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
                    <tr key={room.id} className="hover:bg-stone-50">
                      <td className="px-4 py-2">{cell(<RoomNumber label={room.code} />, 0)}</td>
                      <td className="px-4 py-2">
                        {cell(
                          room.category_id ? (
                            categoryById.get(room.category_id)?.name ?? "—"
                          ) : (
                            <span className="text-stone-400">Sin tipo</span>
                          ),
                          1,
                        )}
                      </td>
                      <td className="px-4 py-2">
                        {cell(room.floor ?? <span className="text-stone-400">—</span>, 2)}
                      </td>
                      <td className="px-4 py-2">
                        {cell(
                          price && price.source !== "none" ? (
                            <span data-testid="room-price">
                              <span className="font-bold text-[var(--alo-ink,#1C2624)]">
                                {formatMoney(price.night_cents)}
                              </span>{" "}
                              <span className="text-xs text-[var(--alo-muted,#5C6663)]">{priceSuffix}</span>
                            </span>
                          ) : (
                            <span className="text-stone-400">Sin precio</span>
                          ),
                          3,
                        )}
                      </td>
                      <td className="px-4 py-2">
                        {cell(
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                              room.status === "active"
                                ? "bg-[var(--alo-accent-soft,#E7EFED)] text-[var(--alo-accent,#134E48)]"
                                : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {STATUS_LABEL[room.status] ?? room.status}
                          </span>,
                          4,
                        )}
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
            {rooms.map((room) => {
              const price = priceByRoom.get(room.id);
              const href = canEdit ? hrefWith({ edit: room.id, page: query.page }) : undefined;
              const suffix =
                price && price.source !== "none"
                  ? price.source === "room"
                    ? "precio propio"
                    : price.source === "room_rate"
                      ? rateLabel(price.rate_name)
                      : "del tipo"
                  : null;
              const cardContent = (
                <>
                  <RoomNumber label={room.code} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-[var(--alo-ink,#1C2624)]">
                      {room.category_id
                        ? (categoryById.get(room.category_id)?.name ?? "—")
                        : "Sin tipo"}
                    </span>
                    <span className="block text-[13px] text-[var(--alo-muted,#5C6663)]">
                      {room.floor ? `Piso ${room.floor}` : "Sin piso"}
                    </span>
                    {room.status !== "active" && (
                      <span className="mt-1 inline-block rounded-full bg-stone-200 px-2.5 py-0.5 text-[11px] font-bold text-stone-700">
                        {STATUS_LABEL[room.status] ?? room.status}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right">
                    {price && price.source !== "none" ? (
                      <>
                        <span className="block font-bold tabular-nums text-[var(--alo-ink,#1C2624)]">
                          {formatMoney(price.night_cents)}
                        </span>
                        <span className="block text-xs text-[var(--alo-muted,#5C6663)]">{suffix}</span>
                      </>
                    ) : (
                      <span className="text-xs text-stone-400">Sin precio</span>
                    )}
                  </span>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--alo-muted,#5C6663)]">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </>
              );
              return (
                <li
                  key={room.id}
                  className="rounded-[var(--alo-radius-card,18px)] border border-[var(--alo-line,#E4E4DF)] bg-[var(--alo-surface,#FFFFFF)] shadow-sm"
                >
                  {href ? (
                    <Link
                      href={href}
                      aria-label={`Habitación ${room.code}`}
                      className="flex items-center gap-3 p-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                    >
                      {cardContent}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 p-3">{cardContent}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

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

      {canCreate && (
        <p className="mt-3 text-sm text-stone-600">
          ¿Muchas habitaciones iguales?{" "}
          <a href={hrefWith({ varias: "1" })} className="font-medium text-[#1C2624] underline underline-offset-2">
            Cargar varias a la vez
          </a>
        </p>
      )}

      {query.varias && canCreate && (
        <SidePanel title="Cargar varias habitaciones" subtitle="Una habitación por cada número" closeHref={hrefWith({})} submit={{ form: "room-range", label: "Crear habitaciones" }}>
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
          </form>
        </SidePanel>
      )}

      {query.nuevo && canCreate && (
        <SidePanel title="Nueva habitación" subtitle="Cobra el precio de su tipo" closeHref={hrefWith({})} submit={{ form: "room-new", label: "Crear habitación" }}>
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
          </form>
        </SidePanel>
      )}

      {editing && canEdit && (
        <SidePanel
          title={`Habitación ${editing.code}`}
          subtitle={STATUS_LABEL[editing.status] ?? editing.status}
          closeHref={hrefWith({ page: query.page })}
          submit={{ form: "room-edit", label: "Guardar cambios" }}
          danger={
            <>
              {editing.status !== "maintenance" && (
                <form action={setRoomStatus}>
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
              <div className="grid grid-cols-2 gap-3">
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
              </div>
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
                layout="panel"
              />
              <p className="text-xs text-stone-500">
                Para el equipo. En la web, el huésped ve la foto del tipo de habitación.
              </p>
            </PanelGroup>
          </form>
        </SidePanel>
      )}

      {canCreate && !query.nuevo && !query.varias && !editing && (
        <ActionBar className="sm:hidden">
          <Link
            href={lodgingHref(hotelId, { tab: "habitaciones", nuevo: "1" })}
            scroll={false}
            className="flex min-h-[var(--alo-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--alo-radius-btn-lg,16px)] bg-[var(--alo-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nueva habitación
          </Link>
        </ActionBar>
      )}
    </>
  );
}

function roomPriceMode(room: Pick<RoomRow, "base_price_cents" | "rate_id">): RoomPriceModeValue {
  if (room.base_price_cents !== null) return "own";
  if (room.rate_id) return "rate";
  return "type";
}
