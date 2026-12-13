import { requirePermission } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SearchSelect } from "@/components/ui/search-select";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import { Badge } from "@/components/ui/badge";
import { Field, inputClass } from "@/components/ui/field";

import {
  createCategory,
  createRoom,
  setRoomStatus,
  updateCategory,
  updateRoom,
} from "./actions";
import { RoomPhotoInput } from "./photo-input";

// Panel dinámico: sesión, permisos y datos por hotel.

type CategoryRow = {
  id: string;
  name: string;
  code: string;
  base_price_cents: number;
  extra_guest_cents: number;
  default_occupancy: number;
  max_occupancy: number;
  photo_url: string | null;
  status: string;
  rate_id: string | null;
};

type RoomPrice = {
  room_id: string;
  night_cents: number;
  extra_guest_cents: number;
  rate_id: string | null;
  rate_name: string | null;
  source: "room" | "room_rate" | "category_rate" | "none";
};

type RateRow = {
  id: string;
  name: string;
  night_cents: number;
  extra_guest_cents: number;
  is_auto: boolean;
  auto_category_id: string | null;
};

type RoomRow = {
  id: string;
  code: string;
  floor: string | null;
  status: string;
  category_id: string | null;
  base_price_cents: number | null;
  extra_guest_cents: number | null;
  room_categories: {
    name: string;
    base_price_cents: number;
    extra_guest_cents: number;
  } | null;
};

function pesos(cents: number): string {
  return formatMoney(cents);
}

const STATUS_LABEL: Record<string, string> = {
  active: "Activa",
  inactive: "Inactiva",
  maintenance: "Mantenimiento",
};

export default async function RoomsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string; q?: string; page?: string }>;
}) {
  const { hotelId } = await params;
  const roomsParams = await searchParams;
  const { error, ok } = roomsParams;
  const pagination = parsePagination(roomsParams, 25);

  const hotel = await requirePermission(hotelId, "rooms", "view");
  const canCreate = can(hotel.permissions, "rooms", "create");
  const canEdit = can(hotel.permissions, "rooms", "edit");
  const canEditRates = can(hotel.permissions, "rates", "edit");

  const supabase = await createClient();

  const { data: categories } = await supabase
    .from("room_categories")
    .select("*")
    .eq("hotel_id", hotelId)
    .order("sort_order", { ascending: true });

  const safeRoomQ = sanitizeIlike(roomsParams.q ?? "");
  const applyRoomFilter = <T extends object>(query: T): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      ilike: (c: string, v: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId);
    if (safeRoomQ) next = next.ilike("code", `%${safeRoomQ}%`);
    return next as T;
  };
  const { count: totalRooms } = await applyRoomFilter(
    supabase.from("rooms").select("id", { count: "exact", head: true }),
  );
  const total = totalRooms ?? 0;

  const { data: rooms } = await applyRoomFilter(
    supabase.from("rooms").select("*, room_categories(name, base_price_cents, extra_guest_cents)"),
  )
    .order("sort_order", { ascending: true })
    .range(pagination.from, pagination.to - 1);

  // Precio efectivo y su origen, calculado en la base (D-199).
  const [{ data: priceRows }, { data: rateRows }] = await Promise.all([
    supabase.rpc("hotel_room_prices", { p_hotel_id: hotelId }),
    supabase
      .from("rates")
      .select("id, name, night_cents, extra_guest_cents, is_auto, auto_category_id")
      .eq("hotel_id", hotelId),
  ]);
  const priceByRoom = new Map(
    ((priceRows ?? []) as RoomPrice[]).map((p) => [p.room_id, p]),
  );
  const rateById = new Map(((rateRows ?? []) as RateRow[]).map((r) => [r.id, r]));
  /** La categoría usa su tarifa automática: sus precios se editan acá. */
  const ownAutoRate = (category: CategoryRow) => {
    const rate = category.rate_id ? rateById.get(category.rate_id) : undefined;
    return Boolean(rate?.is_auto && rate.auto_category_id === category.id);
  };

  const categoryList = (categories ?? []) as unknown as CategoryRow[];
  const roomList = (rooms ?? []) as unknown as RoomRow[];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Habitaciones"
        description="Categorías y habitaciones físicas de este establecimiento."
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      {canCreate && (
        <section className="grid gap-4 lg:grid-cols-2">
          <details className="rounded-xl border border-stone-200 bg-white p-5">
            <summary className="cursor-pointer text-base font-semibold text-stone-900">
              Nueva categoría
            </summary>
            <form action={createCategory} className="mt-4 grid gap-3">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input
                name="name"
                placeholder="Nombre (ej. Doble)"
                required
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
              <input
                name="code"
                placeholder="código (ej. doble)"
                required
                pattern="[a-z0-9][a-z0-9-]{1,62}"
                className="rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm outline-none focus:border-stone-900"
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-stone-600">
                  Precio/noche ($)
                  <input
                    name="basePricePesos"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="120000"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Persona extra ($)
                  <input
                    name="extraGuestPesos"
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue="0"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                  />
                  <span className="mt-1 block text-[11px] leading-tight text-stone-500">
                    0 = cada persona extra paga lo mismo que la noche.
                  </span>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-stone-600">
                  Ocupación
                  <input
                    name="defaultOccupancy"
                    type="number"
                    min="1"
                    defaultValue="1"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                  />
                </label>
                <label className="text-xs text-stone-600">
                  Máximo
                  <input
                    name="maxOccupancy"
                    type="number"
                    min="1"
                    defaultValue="2"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                  />
                </label>
              </div>
              <RoomPhotoInput hotelId={hotelId} />
              <button
                type="submit"
                className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
              >
                Crear categoría
              </button>
            </form>
          </details>

          <details className="rounded-xl border border-stone-200 bg-white p-5">
            <summary className="cursor-pointer text-base font-semibold text-stone-900">
              Nueva habitación
            </summary>
            <form action={createRoom} className="mt-4 grid gap-3">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input
                name="code"
                placeholder="Número o nombre (ej. 101)"
                required
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
              <SearchSelect
                name="categoryId"
                allowEmpty
                emptyLabel="Sin categoría"
                placeholder="Sin categoría"
                aria-label="Categoría de la habitación"
                options={categoryList
                  .filter((category) => category.status === "active")
                  .map((category) => ({
                    value: category.id,
                    label: category.name,
                    keywords: category.name,
                  }))}
              />
              <input
                name="floor"
                placeholder="Piso (opcional)"
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
              <button
                type="submit"
                className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
              >
                Crear habitación
              </button>
            </form>
          </details>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Categorías ({categoryList.length})
        </h2>

        {categoryList.length === 0 ? (
          <EmptyState
            title="Todavía no hay categorías"
            description="Creá la primera desde el formulario de arriba."
          />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {categoryList.map((category) => (
              <li key={category.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {category.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={category.photo_url}
                        alt={`Foto de ${category.name}`}
                        className="h-12 w-20 rounded-lg border border-stone-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-20 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50 text-[10px] text-stone-500">
                        Sin foto
                      </div>
                    )}
                    <div>
                      <p className="font-medium">{category.name}</p>
                      <p className="font-mono text-xs text-stone-500">
                        {category.code}
                      </p>
                    </div>
                  </div>
                  {(() => {
                    const rate = category.rate_id ? rateById.get(category.rate_id) : undefined;
                    const night = rate?.night_cents ?? category.base_price_cents;
                    const extra = rate?.extra_guest_cents ?? category.extra_guest_cents;
                    return (
                      <div className="text-sm text-stone-600">
                        {pesos(night)} · {category.default_occupancy}–{category.max_occupancy} pax
                        <p className="text-xs text-stone-500">
                          {extra > 0
                            ? `Persona extra: ${pesos(extra)}`
                            : "Persona extra: igual a la noche"}
                        </p>
                        {rate && <p className="text-xs text-stone-500">Tarifa: {rate.name}</p>}
                      </div>
                    );
                  })()}
                </div>

                {canEdit && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-medium text-brand-800">
                      Editar categoría
                    </summary>
                    <form action={updateCategory} className="mt-3 grid gap-3">
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="categoryId" value={category.id} />
                      <label className="text-xs text-stone-600">
                        Nombre
                        <input
                          name="name"
                          required
                          defaultValue={category.name}
                          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                        />
                      </label>
                      {!(ownAutoRate(category) && canEditRates) && (
                        <p className="text-xs text-stone-500">
                          Precio: tarifa «
                          {(category.rate_id && rateById.get(category.rate_id)?.name) || "—"}
                          ». Se cambia en{" "}
                          <a
                            href={`/dashboard/${hotelId}/rates`}
                            className="text-brand-800 underline"
                          >
                            Tarifas
                          </a>
                          .
                        </p>
                      )}
                      {ownAutoRate(category) && canEditRates && (
                      <div className="grid grid-cols-2 gap-3">
                        <label className="text-xs text-stone-600">
                          Precio/noche ($)
                          <input
                            name="basePricePesos"
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            defaultValue={category.base_price_cents / 100}
                            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                          />
                        </label>
                        <label className="text-xs text-stone-600">
                          Persona extra ($)
                          <input
                            name="extraGuestPesos"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={category.extra_guest_cents / 100}
                            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                          />
                          <span className="mt-1 block text-[11px] leading-tight text-stone-500">
                            0 = igual que la noche.
                          </span>
                        </label>
                      </div>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <label className="text-xs text-stone-600">
                          Ocupación
                          <input
                            name="defaultOccupancy"
                            type="number"
                            min="1"
                            required
                            defaultValue={category.default_occupancy}
                            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                          />
                        </label>
                        <label className="text-xs text-stone-600">
                          Máximo
                          <input
                            name="maxOccupancy"
                            type="number"
                            min="1"
                            required
                            defaultValue={category.max_occupancy}
                            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                          />
                        </label>
                      </div>
                      <RoomPhotoInput
                        hotelId={hotelId}
                        defaultValue={category.photo_url}
                      />
                      <button
                        type="submit"
                        className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
                      >
                        Guardar cambios
                      </button>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">
          Habitaciones ({total})
        </h2>

        <ListToolbar
          params={roomsParams}
          total={total}
          page={pagination.page}
          totalPages={totalPagesFor(total, pagination.pageSize)}
          searchPlaceholder="Buscar por código de habitación…"
        />

        {roomList.length === 0 ? (
          <EmptyState
            title={roomsParams.q ? "Sin coincidencias" : "Todavía no hay habitaciones"}
            description={
              roomsParams.q
                ? "Probá con otro código o limpiá la búsqueda."
                : "Creá la primera desde el formulario de arriba."
            }
          />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {roomList.map((room) => (
              <li
                key={room.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div>
                  <p className="font-medium">
                    Habitación {room.code}
                    {room.floor ? (
                      <span className="font-normal text-stone-500">
                        {" "}
                        · Piso {room.floor}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-stone-500">
                    {room.room_categories?.name ?? "Sin categoría"}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                    {(() => {
                      const price = priceByRoom.get(room.id);
                      return (
                        <>
                          {price?.source === "room" ? (
                            <Badge tone="info">Precio propio</Badge>
                          ) : price?.source === "room_rate" ? (
                            <Badge tone="info">Tarifa {price.rate_name}</Badge>
                          ) : price?.rate_name ? (
                            <span>Tarifa de la categoría ({price.rate_name}) ·</span>
                          ) : null}
                          <span>
                            {pesos(price?.night_cents ?? 0)}
                            {" / noche"}
                            {room.extra_guest_cents !== null &&
                              ` · extra ${pesos(room.extra_guest_cents)}`}
                          </span>
                        </>
                      );
                    })()}
                  </p>
                  {canEdit && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-medium text-brand-800 underline">
                        Editar habitación
                      </summary>
                      <form
                        action={updateRoom}
                        className="mt-3 grid max-w-xl gap-3 sm:grid-cols-2"
                      >
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="roomId" value={room.id} />
                        <Field label="Código / nombre">
                          <input
                            name="code"
                            required
                            defaultValue={room.code}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Piso (opcional)">
                          <input
                            name="floor"
                            defaultValue={room.floor ?? ""}
                            className={inputClass}
                          />
                        </Field>
                        <div className="sm:col-span-2">
                          <Field label="Categoría">
                            <SearchSelect
                              name="categoryId"
                              allowEmpty
                              emptyLabel="Sin categoría"
                              placeholder="Sin categoría"
                              defaultValue={room.category_id ?? ""}
                              aria-label={`Categoría de la habitación ${room.code}`}
                              options={categoryList.map((c) => ({
                                value: c.id,
                                label: c.name,
                                keywords: c.name,
                              }))}
                            />
                          </Field>
                        </div>
                        <Field
                          label="Precio propio por noche ($)"
                          help={
                            canEditRates
                              ? "Excepción. Vacío = el de su tarifa."
                              : "Solo con permiso para cambiar tarifas."
                          }
                        >
                          <input
                            name="basePricePesos"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={
                              room.base_price_cents !== null
                                ? room.base_price_cents / 100
                                : ""
                            }
                            className={inputClass}
                            disabled={!canEditRates}
                            placeholder="Tarifa"
                          />
                        </Field>
                        <Field
                          label="Precio propio por persona extra ($)"
                          help="Excepción. Vacío = el de su tarifa."
                        >
                          <input
                            name="extraGuestPesos"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={
                              room.extra_guest_cents !== null
                                ? room.extra_guest_cents / 100
                                : ""
                            }
                            className={inputClass}
                            disabled={!canEditRates}
                            placeholder="Tarifa"
                          />
                        </Field>
                        <div className="sm:col-span-2">
                          <button
                            type="submit"
                            className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
                          >
                            Guardar cambios
                          </button>
                        </div>
                      </form>
                    </details>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={
                      room.status === "active"
                        ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800"
                        : "rounded-full bg-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700"
                    }
                  >
                    {STATUS_LABEL[room.status] ?? room.status}
                  </span>

                  {canEdit && room.status !== "maintenance" && (
                    <form action={setRoomStatus}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="roomId" value={room.id} />
                      <input
                        type="hidden"
                        name="status"
                        value={room.status === "active" ? "inactive" : "active"}
                      />
                      <button
                        type="submit"
                        className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                      >
                        {room.status === "active" ? "Dar de baja" : "Reactivar"}
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
