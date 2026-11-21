import {
  getAvailability,
  getPublicCategories,
  getPublicHotel,
  pesos,
} from "@/lib/website";

import { submitWebBooking } from "../actions";

export const instant = false;

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default async function HotelRoomsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    error?: string;
    ok?: string;
  }>;
}) {
  const { slug } = await params;
  const { checkin, checkout, error, ok } = await searchParams;

  const hotel = await getPublicHotel(slug);
  const categories = await getPublicCategories(hotel.id);

  const hasDates = Boolean(checkin && checkout);
  const availability = hasDates
    ? await getAvailability(hotel.id, checkin!, checkout!)
    : [];
  const availabilityByCategory = new Map(
    availability.map((row) => [row.category_id, row]),
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-12">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Habitaciones</h1>
        <p className="text-stone-600">
          Elegí tus fechas para ver la disponibilidad y solicitá tu reserva.
        </p>
      </header>

      {error ? (
        <p
          role="alert"
          className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      ) : null}

      {ok ? (
        <p className="mt-6 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      ) : null}

      <form method="get" className="mt-6 flex flex-wrap items-end gap-3">
        <label className="text-xs text-stone-600">
          Ingreso
          <input
            type="date"
            name="checkin"
            defaultValue={checkin ?? todayISO()}
            className="mt-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <label className="text-xs text-stone-600">
          Salida
          <input
            type="date"
            name="checkout"
            defaultValue={checkout ?? todayISO()}
            className="mt-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-stone-700"
        >
          Consultar
        </button>
      </form>

      {categories.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Próximamente.
        </p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {categories.map((category) => {
            const av = availabilityByCategory.get(category.id);
            return (
              <li
                key={category.id}
                className="rounded-xl border border-stone-200 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg font-medium">{category.name}</h2>
                  <span className="text-lg font-semibold">
                    {pesos(category.base_price_cents)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500">por noche</p>
                {category.description ? (
                  <p className="mt-3 text-sm text-stone-600">
                    {category.description}
                  </p>
                ) : null}
                <p className="mt-3 text-sm text-stone-600">
                  Hasta {category.max_occupancy} huéspedes
                </p>

                {av ? (
                  <p
                    className={`mt-3 rounded-lg px-3 py-2 text-sm font-medium ${
                      av.available_rooms > 0
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {av.available_rooms > 0
                      ? `${av.available_rooms} de ${av.total_rooms} libres`
                      : "Sin disponibilidad"}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <section className="mt-10 rounded-xl border border-stone-200 bg-white p-6">
        <h2 className="text-lg font-semibold">Solicitar reserva</h2>
        <p className="mt-1 text-sm text-stone-600">
          Completá el formulario y te contactamos para confirmar.
        </p>

        <form action={submitWebBooking} className="mt-5 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="hotelId" value={hotel.id} />
          {/* Honeypot: campo oculto para bots. */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />

          <label className="text-xs text-stone-600">
            Nombre completo
            <input
              name="guestName"
              required
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-xs text-stone-600">
            Email
            <input
              name="guestEmail"
              type="email"
              required
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-xs text-stone-600">
            Teléfono
            <input
              name="guestPhone"
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-xs text-stone-600">
            Categoría
            <select
              name="categoryId"
              required
              defaultValue=""
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="" disabled>
                Elegí una habitación
              </option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-stone-600">
            Ingreso
            <input
              name="checkIn"
              type="date"
              required
              defaultValue={checkin ?? todayISO()}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-xs text-stone-600">
            Salida
            <input
              name="checkOut"
              type="date"
              required
              defaultValue={checkout ?? todayISO()}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-xs text-stone-600">
            Habitaciones
            <select
              name="rooms"
              defaultValue="1"
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </select>
          </label>

          <button
            type="submit"
            className="sm:col-span-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-amber-500"
          >
            Enviar solicitud
          </button>
        </form>
      </section>
    </div>
  );
}
