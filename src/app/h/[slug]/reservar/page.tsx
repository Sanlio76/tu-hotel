import type { ReactNode } from "react";

import { cookies } from "next/headers";
import { stayPrice, withoutPromoCents } from "@/lib/stay-price";
import Link from "next/link";

import { formatPortalDate } from "@/components/guest-portal/portal-block-view";
import { hotelToday } from "@/lib/hotel-today";
import {
  guestPartPhoto,
  guestPartText,
  guestScreensOf,
  hideReservarOkAlert,
  resolveGuestParts,
  type GuestScreenId,
  type ResolvedGuestPart,
} from "@/lib/guest-screens";
import {
  BuscadorPart,
  CategoriaCardPart,
  GuestHeroPart,
  ResultadoPart,
  ResumenPart,
} from "@/components/guest-screens/parts";
import { legalDataComplete } from "@/lib/legal-privacy-template";
import { legalTermsComplete } from "@/lib/legal-terms-template";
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

  // Textos/foto de la edición básica (Etapa 2): solo aplican con estilo elegido.
  const partText = (screen: GuestScreenId, partId: string) =>
    galeria ? guestPartText(guestScreens?.screens, screen, partId, lang) : {};
  const heroFotoElegir = guestPartPhoto(guestScreens?.screens, "elegir", "hero", cover);
  const heroFotoConfirmacion = guestPartPhoto(
    guestScreens?.screens,
    "confirmacion",
    "hero",
    cover,
  );
  const guestFontStyle =
    galeria && guestScreens?.options?.font
      ? {
          fontFamily:
            guestScreens.options.font === "serif"
              ? "Georgia, 'Times New Roman', serif"
              : "var(--font-inter), system-ui, sans-serif",
        }
      : undefined;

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

  const heroElegir = galeria && heroFotoElegir.src && !code && partVisible(elegirParts, "hero") ? (
    <GuestHeroPart
      screen="elegir"
      title={partText("elegir", "hero").title ?? t.heroElegir}
      image={heroFotoElegir.src}
      photoPosition={heroFotoElegir.objectPosition}
    />
  ) : null;

  const heroConfirmacion =
    galeria && heroFotoConfirmacion.src && partVisible(confirmacionParts, "hero") ? (
      <GuestHeroPart
        screen="confirmacion"
        title={partText("confirmacion", "hero").title ?? t.heroConfirmacion}
        image={heroFotoConfirmacion.src}
        photoPosition={heroFotoConfirmacion.objectPosition}
      />
    ) : null;

  const buscadorBlock = (
    <BuscadorPart
      slug={slug}
      galeria={galeria}
      cardClass={cardClass}
      heading={partText("elegir", "buscador").title ?? `1 · ${t.elegirFechas}`}
      ingresoLabel={t.ingreso}
      salidaLabel={t.salida}
      checkinValue={checkin ?? todayISO(hotel.timezone)}
      checkoutValue={checkout ?? addDaysISO(checkin ?? todayISO(hotel.timezone), 1)}
      categoryId={category}
      submitLabel={partText("elegir", "buscador").buttonLabel ?? t.consultar}
      nightsLine={
        hasDates && nights > 0 ? `${nights} ${nights === 1 ? t.noche : t.noches}` : null
      }
    />
  );

  const categoriasBlock = hasDates ? (
    <div data-guest-part="categorias" data-guest-screen="elegir" className="mt-6">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
        {partText("elegir", "categorias").title ?? `2 · ${t.habitaciones}`}
      </h2>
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
            <CategoriaCardPart
              key={cat.id}
              galeria={galeria}
              cardClass={cardClass}
              data={{
                name: cat.name,
                photos:
                  cat.room_photos.length === 0
                    ? [categoryPhotoUrl(cat)]
                    : [categoryPhotoUrl(cat), ...cat.room_photos],
                photoLabel: t.fotoDe,
                captionLabel: t.fotosDelTipo,
                galeriaBadge: galeria ? `${t.hasta} ${cat.max_occupancy}` : null,
                freeCount: free,
                freeLabel: `${free} ${t.libres}`,
                unavailableLabel: t.sinDisponibilidad,
                isFromPrice: cat.from_price_cents !== cat.base_price_cents,
                desdeLabel: t.desde,
                fromPriceLabel: pesos(cat.from_price_cents),
                perNightLabel: t.porNoche,
                nightsLine:
                  nights > 0 ? (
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
                  ) : undefined,
                href:
                  free > 0
                    ? `/h/${slug}/reservar?checkin=${checkin}&checkout=${checkout}&category=${cat.id}`
                    : null,
                selectLabel: galeria
                  ? (partText("elegir", "categorias").buttonLabel ?? t.elegirAhora)
                  : t.seleccionar,
              }}
            />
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
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
        {partText("datos", "formulario").title ?? `3 · ${t.tusDatos}`}
      </h2>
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
        partTexts={{
          // Un solo lugar para el texto del botón de enviar: el formulario.
          submitLabel: partText("datos", "formulario").buttonLabel,
          pagoResumenTitle: partText("pago", "resumen").title,
          pagoOpcionesTitle: partText("pago", "opciones").title,
          pagoAccionesTitle: partText("pago", "acciones").title,
        }}
        privacyHref={legalDataComplete(hotel.legal) ? `/h/${slug}/privacidad` : undefined}
        termsHref={legalTermsComplete(hotel.settings, hotel.legal) ? `/h/${slug}/terminos` : undefined}
      />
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
      <ResumenPart
        title={partText("elegir", "resumen").title}
        name={selectedCategory.name}
        datesLine={`${formatPortalDate(checkin!, lang)} → ${formatPortalDate(checkout!, lang)} · ${nights} ${nights === 1 ? t.noche : t.noches}`}
        totalLabel={t.total}
        totalText={resumenTotal != null ? `${t.desde} ${pesos(resumenTotal)}` : undefined}
      />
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
    <div
      className={
        galeria
          ? `guest-galeria${guestScreens?.options?.borders === "rectos" ? " guest-borders-rectos" : guestScreens?.options?.borders === "redondeados" ? " guest-borders-redondeados" : ""}`
          : undefined
      }
      style={guestFontStyle}
    >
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
          <ResultadoPart
            galeria={galeria}
            title={partText("confirmacion", "resultado").title ?? t.solicitudEnviada}
            codeLabel={
              createdBooking?.status === "pending" ? t.numeroSolicitud : t.numeroReserva
            }
            code={code}
            pendingText={
              createdBooking?.status === "pending" ? t.pendienteConfirmacion : undefined
            }
            totalLabel={t.total}
            totalText={createdBooking ? pesos(createdBooking.total_cents) : "—"}
            pagasAhoraLabel={
              createdBooking?.deposit_cents != null &&
              createdBooking.deposit_cents < createdBooking.total_cents
                ? t.pagasAhora
                : undefined
            }
            pagasAhoraText={
              createdBooking?.deposit_cents != null &&
              createdBooking.deposit_cents < createdBooking.total_cents
                ? pesos(createdBooking.deposit_cents)
                : undefined
            }
            restoLabel={
              createdBooking?.deposit_cents != null &&
              createdBooking.deposit_cents < createdBooking.total_cents
                ? t.restoEnHotel
                : undefined
            }
            restoText={
              createdBooking?.deposit_cents != null
                ? pesos(createdBooking.total_cents - createdBooking.deposit_cents)
                : undefined
            }
            payAction={initiateWebPayment}
            slug={slug}
            payCode={code}
            payToken={token}
            payLabel={t.pagarOnline}
          >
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
          </ResultadoPart>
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
