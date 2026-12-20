import { hotelToday } from "@/lib/hotel-today";
import { SiteVisual } from "@/components/site-visual";
import { T, type Lang } from "@/lib/translations";
import {
  pesos,
  type Availability,
  type CanvasObject,
  type PublicCategory,
} from "@/lib/website";

import { initiateWebPayment, submitWebBooking } from "./actions";

function todayISO(timezone?: string): string {
  return hotelToday(timezone);
}

/** Suma días a una fecha ISO (YYYY-MM-DD) en UTC, sin deriva por zona horaria. */
function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

type SiteCanvasProps = {
  hotelName: string;
  hotelId: string;
  slug: string;
  lang: Lang;
  categories: PublicCategory[];
  availabilityByCategory: Map<string, Availability>;
  checkin?: string;
  checkout?: string;
  error?: string;
  ok?: string;
  width: number;
  height: number;
  background: string;
  objects: CanvasObject[];
  /** Páginas del sitio (para el menú); la primera es el inicio. */
  pages: Array<{ slug: string; title: string }>;
  /** Slug de la página que se está mostrando. */
  activeSlug: string;
  /** Ruta base del sitio ("" por dominio propio, "/h/{slug}" en la app). */
  basePath: string;
  /** Contacto del hotel (para "contactar por WhatsApp/email"). */
  contact?: {
    email?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
  };
  /** Código de la reserva recién creada (para ofrecer "pagar online"). */
  code?: string;
  /** Token de la reserva recién creada (lo exige el inicio del pago online). */
  bookingToken?: string;
  /** Zona horaria del hotel para calcular "hoy" en los defaults de fechas. */
  timezone?: string;
};

export function SiteCanvas(props: SiteCanvasProps) {
  const { width: w, height: h, background, objects, basePath, pages } = props;
  const homeSlug = pages[0]?.slug;

  return (
    <SiteVisual
      width={w}
      height={h}
      background={background}
      objects={objects}
      sitePath={basePath}
      homeSlug={homeSlug}
      booking={<Rooms {...props} />}
    />
  );
}

function Rooms(props: SiteCanvasProps) {
  const { categories, availabilityByCategory, checkin, checkout, error, ok, hotelId, slug, lang, contact, code, bookingToken, timezone } =
    props;
  const t = T[lang];
  // Defaults de fechas: ingreso hoy (o el elegido) y salida al día siguiente,
  // para no ofrecer un rango de cero noches al abrir la página.
  const defaultCheckin = checkin ?? todayISO(timezone);
  const defaultCheckout = checkout ?? addDaysISO(defaultCheckin, 1);

  return (
    <div className="h-full overflow-y-auto rounded-xl border border-stone-200 bg-white p-4">
      <h2 className="text-lg font-semibold tracking-tight">{t.habitaciones}</h2>

      {error ? (
        <p className="mt-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {ok ? (
        <p className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
          {ok}
        </p>
      ) : null}

      {code && (
        <div className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3">
          <p className="text-sm font-semibold">
            {t.numeroReserva}: <span className="font-mono">{code}</span>
          </p>
          <form action={initiateWebPayment} className="mt-2">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="code" value={code} />
            {bookingToken && <input type="hidden" name="token" value={bookingToken} />}
            <button
              type="submit"
              className="rounded-lg bg-[var(--site-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
            >
              {t.pagarOnline}
            </button>
          </form>
        </div>
      )}

      <form method="get" action={`/h/${slug}`} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-stone-600">
          {t.ingreso}
          <input
            type="date"
            name="checkin"
            defaultValue={defaultCheckin}
            className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900"
          />
        </label>
        <label className="text-xs text-stone-600">
          {t.salida}
          <input
            type="date"
            name="checkout"
            defaultValue={defaultCheckout}
            className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-[var(--site-primary)] px-3 py-2 text-xs font-medium text-white transition-colors hover:opacity-90"
        >
          {t.consultar}
        </button>
      </form>

      {categories.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-stone-300 p-4 text-xs text-stone-600">
          {t.proximamente}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {categories.map((category) => {
            const av = availabilityByCategory.get(category.id);
            return (
              <li key={category.id} className="rounded-lg border border-stone-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{category.name}</span>
                  <span className="text-sm font-semibold">
                    {category.from_price_cents !== category.base_price_cents
                      ? `${t.desde} `
                      : ""}
                    {pesos(category.from_price_cents)}
                  </span>
                </div>
                {av && (
                  <p
                    className={`mt-1 rounded px-2 py-1 text-xs font-medium ${
                      av.available_rooms > 0 ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"
                    }`}
                  >
                    {av.available_rooms > 0
                      ? `${av.available_rooms} ${t.de} ${av.total_rooms} ${t.libres}`
                      : t.sinDisponibilidad}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form action={submitWebBooking} className="mt-3 space-y-2">
        <h3 className="text-sm font-semibold">{t.pagarOnline}</h3>
        <p className="text-xs text-stone-600">{t.completarFormulario}</p>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="hotelId" value={hotelId} />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

        <input
          name="guestName"
          required
          aria-label={t.nombreCompleto}
          placeholder={t.nombreCompleto}
          className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs outline-none focus:border-stone-900"
        />
        <input
          name="guestEmail"
          type="email"
          required
          aria-label={t.email}
          placeholder={t.email}
          className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs outline-none focus:border-stone-900"
        />
        <div className="grid grid-cols-2 gap-2">
          <select name="categoryId" required defaultValue="" aria-label={t.elegirHabitacion} className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-stone-900">
            <option value="" disabled>
              {t.elegirHabitacion}
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <label className="block text-xs text-stone-600">
            Habitaciones
            <select name="rooms" aria-label="Cantidad de habitaciones" defaultValue="1" className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-stone-900">
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input name="checkIn" type="date" required aria-label={t.ingreso} defaultValue={defaultCheckin} className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900" />
          <input name="checkOut" type="date" required aria-label={t.salida} defaultValue={defaultCheckout} className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900" />
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-[var(--site-accent)] px-3 py-2 text-xs font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
        >
          {t.enviarSolicitud}
        </button>
      </form>

      {contact && (contact.whatsapp || contact.email) && (
        <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-3">
          <p className="text-sm font-semibold">{t.contactanos}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {contact.whatsapp && (
              <a
                href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
              >
                {t.porWhatsApp}
              </a>
            )}
            {contact.email && (
              <a
                href={`mailto:${contact.email}`}
                className="rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-stone-700"
              >
                {t.porEmail}
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
