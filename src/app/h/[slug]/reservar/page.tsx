import { cookies } from "next/headers";
import Link from "next/link";

import { parseLang, T } from "@/lib/translations";
import {
  getAvailability,
  getPublicCategories,
  getPublicHotel,
  pesos,
} from "@/lib/website";

import { initiateWebPayment, submitWebBooking } from "../actions";

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default async function ReservarPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    error?: string;
    ok?: string;
    code?: string;
  }>;
}) {
  const { slug } = await params;
  const { checkin, checkout, error, ok, code } = await searchParams;

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const t = T[lang];

  const hotel = await getPublicHotel(slug);
  const categories = await getPublicCategories(hotel.id);

  const hasDates = Boolean(checkin && checkout);
  const availability = hasDates
    ? await getAvailability(hotel.id, checkin!, checkout!)
    : [];
  const availableByCategory = new Map(
    availability.map((row) => [row.category_id, row]),
  );

  return (
    <div className="mx-auto w-full max-w-xl px-6 py-10">
      <p className="text-sm text-stone-500">
        <Link href={`/h/${slug}`} className="hover:text-stone-900">
          {hotel.name}
        </Link>
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t.reservar}</h1>

      {error ? (
        <p className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      {ok ? (
        <p className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
          {ok}
        </p>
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

      <div className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
        <form method="get" action={`/h/${slug}/reservar`} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-stone-700">
            {t.ingreso}
            <input
              type="date"
              name="checkin"
              defaultValue={checkin ?? todayISO()}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <label className="text-sm text-stone-700">
            {t.salida}
            <input
              type="date"
              name="checkout"
              defaultValue={checkout ?? todayISO()}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <button
            type="submit"
            className="sm:col-span-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-stone-700"
          >
            {t.consultar}
          </button>
        </form>
      </div>

      {hasDates && categories.length > 0 && (
        <ul className="mt-4 space-y-2">
          {categories.map((category) => {
            const av = availableByCategory.get(category.id);
            return (
              <li
                key={category.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">{category.name}</p>
                  <p className="text-xs text-stone-500">
                    {av && av.available_rooms > 0
                      ? `${av.available_rooms} ${t.de} ${av.total_rooms} ${t.libres}`
                      : t.sinDisponibilidad}
                  </p>
                </div>
                <span className="text-sm font-semibold">{pesos(category.base_price_cents)}</span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-base font-semibold">{t.pagarOnline}</h2>
        <p className="text-xs text-stone-500">{t.completarFormulario}</p>

        <form action={submitWebBooking} className="mt-4 space-y-3">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="hotelId" value={hotel.id} />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              name="guestName"
              required
              placeholder={t.nombreCompleto}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
            <input
              name="guestEmail"
              type="email"
              required
              placeholder={t.email}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </div>

          <input
            name="guestPhone"
            placeholder={t.telefono}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <select
              name="categoryId"
              required
              defaultValue=""
              className="rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="" disabled>
                {t.elegirHabitacion}
              </option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <select
              name="rooms"
              defaultValue="1"
              className="rounded-lg border border-stone-300 bg-white px-2 py-2 text-sm outline-none focus:border-stone-900"
            >
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              name="checkIn"
              type="date"
              required
              defaultValue={checkin ?? todayISO()}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
            <input
              name="checkOut"
              type="date"
              required
              defaultValue={checkout ?? todayISO()}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-[var(--site-accent)] px-4 py-2 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
          >
            {t.enviarSolicitud}
          </button>
        </form>
      </div>
    </div>
  );
}
