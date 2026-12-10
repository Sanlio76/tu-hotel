import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import { createCategory, createRoom, setRoomStatus, updateCategory } from "./actions";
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
};

type RoomRow = {
  id: string;
  code: string;
  floor: string | null;
  status: string;
  category_id: string | null;
  room_categories: { name: string } | null;
};

function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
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
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok } = await searchParams;

  const hotel = await requirePermission(hotelId, "rooms", "view");
  const canCreate = can(hotel.permissions, "rooms", "create");
  const canEdit = can(hotel.permissions, "rooms", "edit");

  const supabase = await createClient();

  const { data: categories } = await supabase
    .from("room_categories")
    .select("*")
    .eq("hotel_id", hotelId)
    .order("sort_order", { ascending: true });

  const { data: rooms } = await supabase
    .from("rooms")
    .select("*, room_categories(name)")
    .eq("hotel_id", hotelId)
    .order("sort_order", { ascending: true });

  const categoryList = (categories ?? []) as unknown as CategoryRow[];
  const roomList = (rooms ?? []) as unknown as RoomRow[];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Habitaciones</h1>
        <p className="text-sm text-stone-600">
          Categorías y habitaciones físicas de este establecimiento.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      {canCreate && (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              Nueva categoría
            </h2>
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
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-semibold uppercase text-stone-500">
              Nueva habitación
            </h2>
            <form action={createRoom} className="mt-4 grid gap-3">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input
                name="code"
                placeholder="Número o nombre (ej. 101)"
                required
                className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
              <select
                name="categoryId"
                defaultValue=""
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
              >
                <option value="">Sin categoría</option>
                {categoryList
                  .filter((category) => category.status === "active")
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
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
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase text-stone-500">
          Categorías ({categoryList.length})
        </h2>

        {categoryList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Todavía no hay categorías.
          </p>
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
                  <div className="text-sm text-stone-600">
                    {pesos(category.base_price_cents)} · {category.default_occupancy}–
                    {category.max_occupancy} pax
                    <p className="text-xs text-stone-500">
                      {category.extra_guest_cents > 0
                        ? `Persona extra: ${pesos(category.extra_guest_cents)}`
                        : "Persona extra: igual a la noche"}
                    </p>
                  </div>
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
        <h2 className="text-sm font-semibold uppercase text-stone-500">
          Habitaciones ({roomList.length})
        </h2>

        {roomList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            Todavía no hay habitaciones.
          </p>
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
