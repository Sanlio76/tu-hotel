import type { ReactNode } from "react";

import { cookies } from "next/headers";
import { stayPrice, withoutPromoCents } from "@/lib/stay-price";
import Link from "next/link";

import { formatPortalDate } from "@/components/guest-portal/portal-block-view";
import { hotelToday } from "@/lib/hotel-today";
import {
  guestScreensOf,
  hideReservarOkAlert,
  resolveGuestParts,
  type ResolvedGuestPart,
} from "@/lib/guest-screens";
import { legalDataComplete } from "@/lib/legal-privacy-template";
import { parseLang, T } from "@/lib/translations";
import { categoryPhotoUrl } from "@/lib/room-category";
import {
  getAvailability,
  getPublicCategories,
  getPublicCategoryQuote,
  getPublicCategoryQuotes,
  type StayQuote,
  getPublicHotel,
  homeCoverPhoto,
  pesos,
} from "@/lib/website";

import { createAdminClient } from "@/lib/supabase/admin";

import { initiateWebPayment } from "../actions";
import "../guest-galeria.css";
import { ReservationForm } from "./reservation-form";
import { SinHabitaciones } from "./sin-habitaciones";
import { RoomGallery } from "./room-gallery";

function todayISO(timezone?: string): string {
  return hotelToday(timezone);
}

/** Suma días a una fecha ISO (YYYY-MM-DD) en UTC, sin deriva por zona horaria. */
function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

function nightsBetween(checkin: string, checkout: string): number {
  const a = new Date(checkin).getTime();
  const b = new Date(checkout).getTime();
  return Math.round((b - a) / 86_400_000);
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
    t?: string;
  }>;
}) {
  const { slug } = await params;
  const { checkin, checkout, category, error, ok, code, t: token } = await searchParams;

  const cookieStore = await cookies();
  const lang = parseLang(cookieStore.get("lang")?.value);
  const t = T[lang];

  const hotel = await getPublicHotel(slug);
  const categories = await getPublicCategories(hotel.id);

  // Plantillas del huésped (Etapa 1): sin estilo elegido, todo como hoy.
  const guestScreens = guestScreensOf(hotel.content);
  const galeria = guestScreens?.style === "galeria";
  const elegirParts = resolveGuestParts("elegir", guestScreens?.screens?.elegir);
  const confirmacionParts = resolveGuestParts("confirmacion", guestScreens?.screens?.confirmacion);
  const pagoParts = resolveGuestParts("pago", guestScreens?.screens?.pago);
  const partVisible = (parts: ResolvedGuestPart[], id: string) =>
    parts.find((p) => p.id === id)?.visible ?? true;
  const cover = galeria ? homeCoverPhoto(hotel.content) : null;

  const hasDates = Boolean(checkin && checkout);
  const nights = hasDates ? nightsBetween(checkin!, checkout!) : 0;
  // Precio con promo calculado en la base (E.131); si falla, la estimación local.
  const quotes =
    nights > 0 && nights <= 60
      ? await getPublicCategoryQuotes(
          hotel.id,
          checkin!,
          checkout!,
          Math.max(1, ...categories.map((c) => c.max_occupancy || 1)),
        )
      : new Map<string, StayQuote[]>();
  const availability = hasDates
    ? await getAvailability(hotel.id, checkin!, checkout!)
    : [];
  const byCategory = new Map(availability.map((row) => [row.category_id, row]));

  const selectedCategory = categories.find((c) => c.id === category) ?? null;

  // Cotización singular por tipo (0137): es la que trae los extras por separado,
  // necesarios para tachar el precio sin promo correcto (normal + extras).
  const listQuotes = new Map<string, StayQuote | null>();
  if (nights > 0 && nights <= 60) {
    const singulars = await Promise.all(
      categories.map((c) => getPublicCategoryQuote(hotel.id, c.id, checkin!, checkout!, 0)),
    );
    categories.forEach((c, i) => listQuotes.set(c.id, singulars[i]));
  }
  const selectedQuotes: StayQuote[] =
    selectedCategory && nights > 0 && nights <= 60
      ? (
          await Promise.all(
            Array.from(
              { length: Math.min(20, Math.max(1, selectedCategory.max_occupancy || 1)) + 1 },
              (_, adults) => getPublicCategoryQuote(hotel.id, selectedCategory.id, checkin!, checkout!, adults),
            ),
          )
        ).filter((q): q is StayQuote => q !== null)
      : [];

  // Montos de la reserva recién creada (seña vs. total) para el paso de pago.
  let createdBooking: { total_cents: number; deposit_cents: number | null; status: string } | null =
    null;
  if (code) {
    const { data } = await createAdminClient()
      .from("bookings")
      .select("total_cents, deposit_cents, status")
      .eq("code", code)
      .eq("hotel_id", hotel.id)
      .maybeSingle();
    createdBooking = data ?? null;
  }

  const cardClass = galeria ? "guest-card " : "";

  const heroElegir = galeria && cover && !code && partVisible(elegirParts, "hero") ? (
    <div
      data-guest-part="hero"
      data-guest-screen="elegir"
      className="relative h-52 w-full overflow-hidden sm:h-64"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
      <div className="absolute inset-x-0 bottom-0">
        <div className="mx-auto w-full max-w-6xl px-4 pb-5 sm:px-6">
          <h1 className="text-4xl font-extrabold tracking-tight text-white">{t.heroElegir}</h1>
        </div>
      </div>
    </div>
  ) : null;

  const heroConfirmacion =
    galeria && cover && partVisible(confirmacionParts, "hero") ? (
      <div
        data-guest-part="hero"
        data-guest-screen="confirmacion"
        className="relative h-40 w-full overflow-hidden sm:h-52"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-x-0 bottom-0">
          <div className="mx-auto w-full max-w-6xl px-4 pb-4 sm:px-6">
            <p className="text-3xl font-extrabold tracking-tight text-white">{t.heroConfirmacion}</p>
          </div>
        </div>
      </div>
    ) : null;

  const buscadorBlock = (
    <div
      data-guest-part="buscador"
      data-guest-screen="elegir"
      className={`${cardClass}mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm`}
    >
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">1 · {t.elegirFechas}</h2>
      <form method="get" action={`/h/${slug}/reservar`} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        {category && <input type="hidden" name="category" value={category} />}
        <label className={`text-sm text-stone-700 ${galeria ? "guest-field" : ""}`}>
          {galeria ? <span>{t.ingreso}</span> : t.ingreso}
          <input
            type="date"
            name="checkin"
            defaultValue={checkin ?? todayISO(hotel.timezone)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <label className={`text-sm text-stone-700 ${galeria ? "guest-field" : ""}`}>
          {galeria ? <span>{t.salida}</span> : t.salida}
          <input
            type="date"
            name="checkout"
            defaultValue={checkout ?? addDaysISO(checkin ?? todayISO(hotel.timezone), 1)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
        <button
          type="submit"
          className={`self-end rounded-lg px-5 py-2.5 text-sm font-medium text-white transition-colors ${
            galeria
              ? "bg-[var(--site-primary)] hover:opacity-90"
              : "bg-brand-800 hover:bg-brand-700"
          }`}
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
  );

  const categoriasBlock = hasDates ? (
    <div data-guest-part="categorias" data-guest-screen="elegir" className="mt-6">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">2 · {t.habitaciones}</h2>
      {categories.length === 0 ? (
        <SinHabitaciones
          message={t.sinHabitaciones}
          contact={hotel.contact}
          labels={{ whatsapp: t.porWhatsApp, telefono: t.telefono, email: t.porEmail }}
          className={`${cardClass}mt-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm`}
        />
      ) : (
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {categories.map((cat) => {
          const av = byCategory.get(cat.id);
          const free = av?.available_rooms ?? 0;
          const listQuote = listQuotes.get(cat.id) ?? quotes.get(cat.id)?.find((q) => q.adults === 0);
          // Estimación «desde», noche por noche con fin de semana (E.130).
          const localTotal = stayPrice(
            {
              weekdayNight: cat.from_price_cents,
              weekdayExtra: cat.extra_guest_cents,
              weekendNight: cat.from_weekend_price_cents,
              weekendExtra: cat.weekend_extra_guest_cents,
              occupancy: cat.occupancy,
            },
            checkin!,
            checkout!,
            null,
            cat.weekend,
            undefined,
            {
              perStayCents: listQuote?.extras_per_stay_cents ?? 0,
              perNightCents:
                nights > 0 && listQuote?.extras_per_night_cents
                  ? Math.round(listQuote.extras_per_night_cents / nights)
                  : 0,
            },
          ).total;
          const total = listQuote?.total_cents ?? localTotal;
          const sinPromo = listQuote
            ? withoutPromoCents({
                totalCents: listQuote.total_cents ?? 0,
                normalCents: listQuote.normal_cents,
                extrasPerStayCents: listQuote.extras_per_stay_cents,
                extrasPerNightCents: listQuote.extras_per_night_cents,
              })
            : null;
          return (
            <div
              key={cat.id}
              className={`${cardClass}overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm`}
            >
              <div className="relative">
                {cat.room_photos.length === 0 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={categoryPhotoUrl(cat)}
                    alt={cat.name}
                    className="h-40 w-full object-cover"
                  />
                ) : (
                  <RoomGallery
                    name={cat.name}
                    photos={[categoryPhotoUrl(cat), ...cat.room_photos]}
                    photoLabel={t.fotoDe}
                    caption={t.fotosDelTipo}
                  />
                )}
                {galeria && (
                  <span className="absolute bottom-2 left-2 bg-[var(--site-accent)] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[var(--site-text)] uppercase">
                    {t.hasta} {cat.max_occupancy}
                  </span>
                )}
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{cat.name}</h3>
                  {!galeria && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        free > 0 ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-600"
                      }`}
                    >
                      {free > 0 ? `${free} ${t.libres}` : t.sinDisponibilidad}
                    </span>
                  )}
                </div>
                {galeria ? (
                  <p className="mt-1">
                    {cat.from_price_cents !== cat.base_price_cents && (
                      <span className="mr-1 text-sm text-stone-500">{t.desde}</span>
                    )}
                    <span className="text-2xl font-extrabold text-[var(--site-text)]">
                      {pesos(cat.from_price_cents)}
                    </span>{" "}
                    <span className="text-sm text-stone-500">{t.porNoche}</span>
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-stone-500">
                    {cat.from_price_cents !== cat.base_price_cents
                      ? `${t.desde} `
                      : ""}
                    {pesos(cat.from_price_cents)} {t.porNoche}
                  </p>
                )}
                {nights > 0 && (
                  <p className="mt-2 border-t border-stone-100 pt-2 text-sm">
                    {nights} {nights === 1 ? t.noche : t.noches} ·{" "}
                    <span className="font-semibold">
                      {t.desde} {pesos(total)}
                    </span>
                    {listQuote?.promo_name && sinPromo != null && sinPromo > total && (
                      <>
                        {" "}
                        <span className="text-stone-400 line-through">{pesos(sinPromo)}</span>{" "}
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                          {listQuote.promo_name}
                        </span>
                      </>
                    )}
                  </p>
                )}
                {free > 0 ? (
                  <Link
                    href={`/h/${slug}/reservar?checkin=${checkin}&checkout=${checkout}&category=${cat.id}`}
                    className={`mt-3 block ${
                      galeria ? "rounded" : "rounded-lg"
                    } px-4 py-2 text-center text-sm font-medium text-white transition-colors ${
                      galeria
                        ? "bg-[var(--site-primary)] hover:opacity-90"
                        : "bg-brand-800 hover:bg-brand-700"
                    }`}
                  >
                    {galeria ? t.elegirAhora : t.seleccionar}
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
      )}
    </div>
  ) : null;

  const elegirBlocks: Record<string, ReactNode> = {
    buscador: buscadorBlock,
    categorias: categoriasBlock,
  };

  const formularioBlock = selectedCategory ? (
    <div
      data-guest-part="formulario"
      data-guest-screen="datos"
      className={`${cardClass}mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm`}
    >
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">3 · {t.tusDatos}</h2>
      <p className="mt-2 text-sm font-medium">{selectedCategory.name}</p>

      <ReservationForm
        slug={slug}
        hotelId={hotel.id}
        checkin={checkin ?? ""}
        checkout={checkout ?? ""}
        nights={nights}
        category={{
          id: selectedCategory.id,
          name: selectedCategory.name,
          // Estimación con el precio «desde» (puede haber precios propios por habitación).
          base_price_cents: selectedCategory.from_price_cents,
          extra_guest_cents: selectedCategory.extra_guest_cents,
          weekend_price_cents: selectedCategory.from_weekend_price_cents,
          weekend_extra_guest_cents: selectedCategory.weekend_extra_guest_cents,
          weekend: selectedCategory.weekend,
          max_occupancy: selectedCategory.max_occupancy,
          occupancy: selectedCategory.occupancy,
        }}
        quotes={selectedQuotes.length > 0 ? selectedQuotes : (quotes.get(selectedCategory.id) ?? [])}
        t={t as unknown as Record<string, string>}
        depositPercent={
          typeof hotel.settings.deposit_percent === "number"
            ? hotel.settings.deposit_percent
            : null
        }
        depositMinCents={
          typeof hotel.settings.deposit_min_cents === "number"
            ? hotel.settings.deposit_min_cents
            : null
        }
        pagoParts={pagoParts}
        galeria={galeria}
      />
      {legalDataComplete(hotel.legal) && (
        <p className="mt-3 text-xs text-stone-500">
          {lang === "en" ? (
            <>
              By submitting you accept our{" "}
              <Link href={`/h/${slug}/privacidad`} className="underline">
                privacy policy
              </Link>
              .
            </>
          ) : (
            <>
              Al enviar aceptás la{" "}
              <Link href={`/h/${slug}/privacidad`} className="underline">
                política de privacidad
              </Link>
              .
            </>
          )}
        </p>
      )}
    </div>
  ) : null;

  // Resumen lateral de Galería (solo computadora, solo con categoría elegida):
  // muestra datos ya calculados arriba; no agrega botones ni campos nuevos.
  const resumenTotal = selectedCategory
    ? (listQuotes.get(selectedCategory.id)?.total_cents ??
      quotes.get(selectedCategory.id)?.find((q) => q.adults === 0)?.total_cents ??
      null)
    : null;
  const resumenAside =
    galeria && selectedCategory && hasDates && partVisible(elegirParts, "resumen") ? (
      <aside
        data-guest-part="resumen"
        data-guest-screen="elegir"
        className="guest-resumen mt-8 hidden p-5 lg:sticky lg:top-20 lg:mt-0 lg:block"
      >
        <p className="text-sm font-semibold">{selectedCategory.name}</p>
        <p className="mt-1 text-sm text-white/85">
          {formatPortalDate(checkin!, lang)} → {formatPortalDate(checkout!, lang)} · {nights}{" "}
          {nights === 1 ? t.noche : t.noches}
        </p>
        {resumenTotal != null && (
          <p className="mt-3 flex items-baseline justify-between">
            <span className="text-sm font-semibold uppercase tracking-wide">{t.total}</span>
            <span className="guest-resumen-total text-2xl font-extrabold">
              {t.desde} {pesos(resumenTotal)}
            </span>
          </p>
        )}
      </aside>
    ) : null;

  const mainColumn = (
    <>
      {elegirParts
        .filter(
          (p) =>
            p.visible &&
            (p.id === "buscador" || p.id === "categorias") &&
            // Confirmación Galería: sin buscador (queda el enlace a otra reserva).
            !(galeria && code && p.id === "buscador"),
        )
        .map((p) => (
          <div key={p.id}>{elegirBlocks[p.id]}</div>
        ))}
      {formularioBlock}
    </>
  );

  return (
    <div className={galeria ? "guest-galeria" : undefined}>
      {galeria ? (code ? heroConfirmacion : heroElegir) : null}
      <div
        className={
          galeria
            ? "mx-auto w-full max-w-6xl px-4 pb-6 sm:px-6 sm:pb-10"
            : "mx-auto w-full max-w-3xl px-6 py-10"
        }
      >
        {!galeria && (
          <p className="text-sm text-stone-500">
            <Link href={`/h/${slug}`} className="hover:text-stone-900">
              {hotel.name}
            </Link>
          </p>
        )}
        {!heroElegir && !(galeria && code) && (
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{t.reservar}</h1>
        )}

        {error ? (
          <p className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>
        ) : null}
        {ok && !hideReservarOkAlert(galeria, code, ok) ? (
          <p className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>
        ) : null}

      {code && (
        <>
          <div
            data-guest-part="resultado"
            data-guest-screen="confirmacion"
            className={
              galeria
                ? "guest-card mt-4 rounded border border-transparent bg-white p-5"
                : "mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4"
            }
          >
            {galeria && (
              <h2 className="text-2xl font-extrabold tracking-tight text-[var(--site-text)]">
                {t.solicitudEnviada}
              </h2>
            )}
            <p className={`text-sm font-semibold ${galeria ? "mt-3" : ""}`}>
              {createdBooking?.status === "pending" ? t.numeroSolicitud : t.numeroReserva}:{" "}
              <span className="font-mono">{code}</span>
            </p>
            {createdBooking?.status === "pending" ? (
              <p className="mt-1 text-sm text-stone-700">{t.pendienteConfirmacion}</p>
            ) : null}
            {createdBooking && (
              <div className={galeria ? "guest-dark mt-3 space-y-1 rounded p-4 text-sm" : "mt-2 space-y-1 text-sm"}>
                <p className="flex justify-between">
                  <span className="text-stone-600">{t.total}</span>
                  <span className={`font-semibold ${galeria ? "guest-accent-text" : ""}`}>
                    {pesos(createdBooking.total_cents)}
                  </span>
                </p>
                {createdBooking.deposit_cents != null &&
                  createdBooking.deposit_cents < createdBooking.total_cents && (
                    <>
                      <p className="flex justify-between">
                        <span className="text-stone-600">{t.pagasAhora}</span>
                        <span className="font-semibold">
                          {pesos(createdBooking.deposit_cents)}
                        </span>
                      </p>
                      <p className="flex justify-between">
                        <span className="text-stone-600">{t.restoEnHotel}</span>
                        <span>
                          {pesos(createdBooking.total_cents - createdBooking.deposit_cents)}
                        </span>
                      </p>
                    </>
                  )}
              </div>
            )}
            <form action={initiateWebPayment} className="mt-3">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="code" value={code} />
              {token && <input type="hidden" name="token" value={token} />}
              <button
                type="submit"
                className={`rounded-lg bg-[var(--site-accent)] px-4 py-2 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5 ${
                  galeria ? "w-full" : ""
                }`}
              >
                {t.pagarOnline}
              </button>
            </form>
            {hotel.contact &&
            (hotel.contact.whatsapp || hotel.contact.phone || hotel.contact.email) ? (
              <details className="mt-3">
                <summary
                className={
                  galeria
                    ? "block w-full cursor-pointer rounded border border-stone-300 bg-white px-4 py-2 text-center text-sm font-semibold text-stone-800 hover:bg-stone-50"
                    : "inline-block cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                }
              >
                  {t.consultarHotel}
                </summary>
                <div className="mt-2 flex flex-wrap gap-2 text-sm">
                  {hotel.contact.whatsapp ? (
                    <a
                      href={`https://wa.me/${hotel.contact.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(t.consultaPorSolicitud.replace("{code}", code))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={
                        galeria
                          ? "rounded-lg bg-[var(--guest-wa)] px-3 py-1.5 font-medium text-white hover:brightness-110"
                          : "rounded-lg border border-emerald-400 bg-white px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-50"
                      }
                    >
                      {t.porWhatsApp}: {hotel.contact.whatsapp}
                    </a>
                  ) : null}
                  {hotel.contact.phone ? (
                    <a
                      href={`tel:${(hotel.contact.phone.trim().startsWith("+") ? "+" : "") + hotel.contact.phone.replace(/\D/g, "")}`}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50"
                    >
                      {t.telefono}: {hotel.contact.phone}
                    </a>
                  ) : null}
                  {hotel.contact.email ? (
                    <a
                      href={`mailto:${hotel.contact.email}?subject=${encodeURIComponent(t.consultaPorSolicitud.replace("{code}", code))}`}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50"
                    >
                      {t.porEmail}: {hotel.contact.email}
                    </a>
                  ) : null}
                </div>
              </details>
            ) : null}
            {token && (
              <Link
                href={`/h/${slug}/checkin/${token}`}
                className={
                  galeria
                    ? "mt-3 block w-full rounded border border-emerald-400 bg-white px-4 py-2 text-center text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-50"
                    : "mt-3 inline-block rounded-lg border border-emerald-400 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition-colors hover:bg-emerald-50"
                }
              >
                Completar datos de los huéspedes
              </Link>
            )}
          </div>
          {galeria && (
            <p className="mt-6 text-center">
              <Link
                href={`/h/${slug}/reservar`}
                className="inline-block rounded bg-[var(--site-primary)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              >
                {t.otraReserva}
              </Link>
            </p>
          )}
        </>
      )}

      {galeria ? (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
          <div className="min-w-0">{mainColumn}</div>
          {resumenAside}
        </div>
      ) : (
        mainColumn
      )}
      </div>
    </div>
  );
}
