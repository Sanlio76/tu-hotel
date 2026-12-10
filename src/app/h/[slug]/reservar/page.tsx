import { cookies } from "next/headers";
import Link from "next/link";

import { parseLang, T } from "@/lib/translations";
import {
  getAvailability,
  getPublicCategories,
  getPublicHotel,
  pesos,
  type PublicCategory,
} from "@/lib/website";

import { initiateWebPayment, submitWebBooking } from "../actions";

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function nightsBetween(checkin: string, checkout: string): number {
  const a = new Date(checkin).getTime();
  const b = new Date(checkout).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** Foto ficticia por categoría; más adelante cada hotel carga la suya. */
function categoryPhoto(category: PublicCategory): string {
  return `https://picsum.photos/seed/habitacion-${category.code}/800/500`;
}

export default async function ReservarPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    category?: string;
    error?: string;
    ok?: string;
    code?: string;
  }>;
}) {
  const { slug } = await params;
  const { checkin, checkout, category, error, ok, code } = await searchParams;

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const t = T[lang];

  const hotel = await getPublicHotel(slug);
  const categories = await getPublicCategories(hotel.id);

  const hasDates = Boolean(checkin && checkout);
  const nights = hasDates ? nightsBetween(checkin!, checkout!) : 0;
  const availability = hasDates
    ? await getAvailability(hotel.id, checkin!, checkout!)
    : [];
  const byCategory = new Map(availability.map((row) => [row.category_id, row]));

  const selectedCategory = categories.find((c) => c.id === category) ?? null;
  const selectedTotal = selectedCategory && nights > 0 ? nights * selectedCategory.base_price_cents : 0;

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <p className="text-sm text-stone-500">
        <Link href={`/h/${slug}`} className="hover:text-stone-900">
          {hotel.name}
        </Link>
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{t.reservar}</h1>

      {error ? (
        <p className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>
      ) : null}
      {ok ? (
        <p className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>
      ) : null}

      {code && (
        <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
          <p className="text-sm font-semibold">
            {t.numeroReserva}: <span className="font-mono">{code}</span>
          </p>
          <form action={initiateWebPayment} className="mt-3">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="code" value={code} />
            <button
              type="submit"
              className="rounded-lg bg-[var(--site-accent)] px-4 py-2 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
            >
              {t.pagarOnline}
            </button>
          </form>
        </div>
      )}

      {/* Fechas */}
      <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">1 · {t.elegirFechas}</h2>
        <form method="get" action={`/h/${slug}/reservar`} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          {category && <input type="hidden" name="category" value={category} />}
          <label className="text-sm text-stone-700">
            {t.ingreso}
            <input
              type="date"
              name="checkin"
              defaultValue={checkin ?? todayISO()}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-sm text-stone-700">
            {t.salida}
            <input
              type="date"
              name="checkout"
              defaultValue={checkout ?? todayISO()}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <button
            type="submit"
            className="self-end rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-stone-700"
          >
            {t.consultar}
          </button>
        </form>
        {hasDates && nights > 0 && (
          <p className="mt-2 text-sm text-stone-600">
            {nights} {nights === 1 ? t.noche : t.noches}
          </p>
        )}
      </div>

      {/* Habitaciones */}
      {hasDates && (
        <div className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">2 · {t.habitaciones}</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {categories.map((cat) => {
              const av = byCategory.get(cat.id);
              const free = av?.available_rooms ?? 0;
              const total = nights * cat.base_price_cents;
              return (
                <div
                  key={cat.id}
                  className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={categoryPhoto(cat)}
                    alt={cat.name}
                    className="h-40 w-full object-cover"
                  />
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold">{cat.name}</h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          free > 0 ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-600"
                        }`}
                      >
                        {free > 0 ? `${free} ${t.libres}` : t.sinDisponibilidad}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-stone-500">
                      {pesos(cat.base_price_cents)} {t.porNoche}
                    </p>
                    {nights > 0 && (
                      <p className="mt-2 border-t border-stone-100 pt-2 text-sm">
                        {nights} {nights === 1 ? t.noche : t.noches} ·{" "}
                        <span className="font-semibold">{pesos(total)}</span>
                      </p>
                    )}
                    {free > 0 ? (
                      <Link
                        href={`/h/${slug}/reservar?checkin=${checkin}&checkout=${checkout}&category=${cat.id}`}
                        className="mt-3 block rounded-lg bg-brand-800 px-4 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-brand-700"
                      >
                        {t.seleccionar}
                      </Link>
                    ) : (
                      <span className="mt-3 block rounded-lg bg-stone-100 px-4 py-2 text-center text-sm text-stone-400">
                        {t.sinDisponibilidad}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Formulario de reserva */}
      {selectedCategory && (
        <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">3 · {t.tusDatos}</h2>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="font-medium">{selectedCategory.name}</p>
            {selectedTotal > 0 && <p className="font-semibold">{pesos(selectedTotal)}</p>}
          </div>

          <form action={submitWebBooking} className="mt-4 space-y-3">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="hotelId" value={hotel.id} />
            <input type="hidden" name="categoryId" value={selectedCategory.id} />
            <input type="hidden" name="checkIn" value={checkin ?? ""} />
            <input type="hidden" name="checkOut" value={checkout ?? ""} />
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                name="guestName"
                required
                placeholder={t.nombreCompleto}
                className="rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
              />
              <input
                name="guestEmail"
                type="email"
                required
                placeholder={t.email}
                className="rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
              />
            </div>
            <input
              name="guestPhone"
              placeholder={t.telefono}
              className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
            />
            <input type="hidden" name="rooms" value="1" />

            <button
              type="submit"
              className="w-full rounded-lg bg-[var(--site-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
            >
              {t.enviarSolicitud}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
