"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import type { ResolvedGuestPart } from "@/lib/guest-screens";
import { MAX_CHILD_AGE, maxTierGuests, tiersSummary, type OccupancyTier } from "@/lib/occupancy";
import { promoSavingsCents, stayPrice, withoutPromoCents, type WeekendConfig } from "@/lib/stay-price";
import type { StayQuote } from "@/lib/website";

import { quoteWebStay, submitWebBooking, type WebStayQuote } from "../actions";

function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function formatPesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

export function ReservationForm({
  slug,
  hotelId,
  checkin,
  checkout,
  nights,
  category,
  t,
  depositPercent = null,
  depositMinCents = null,
  quotes = [],
  pagoParts,
  galeria = false,
  privacyHref,
  termsHref,
  preview = false,
  partTexts,
}: {
  slug: string;
  hotelId: string;
  checkin: string;
  checkout: string;
  nights: number;
  category: {
    id: string;
    name: string;
    base_price_cents: number;
    extra_guest_cents: number;
    weekend_price_cents: number;
    weekend_extra_guest_cents: number;
    weekend: WeekendConfig;
    max_occupancy: number;
    /** Tramos por cantidad de personas (Paquete 23); vacío = persona extra. */
    occupancy?: OccupancyTier[];
  };
  t: Record<string, string>;
  depositPercent?: number | null;
  depositMinCents?: number | null;
  /** Precio con promo de la base por cantidad de personas (E.131). */
  quotes?: StayQuote[];
  /** Partes de la pantalla de pago ya resueltas (Etapa 1); sin prop, orden de hoy. */
  pagoParts?: ResolvedGuestPart[];
  /** Piel Galería: etiquetas adentro de los campos (Etapa 1, correcciones). */
  galeria?: boolean;
  /** Enlaces legales del texto antes de enviar (solo si la página existe). */
  privacyHref?: string;
  termsHref?: string;
  /** Vista previa del editor (Etapa 2): no envía nada al servidor. */
  preview?: boolean;
  /** Textos de edición básica por parte (Etapa 2), ya resueltos por idioma. */
  partTexts?: {
    submitLabel?: string;
    pagoResumenTitle?: string;
    pagoOpcionesTitle?: string;
    pagoAccionesTitle?: string;
  };
}) {
  const [adults, setAdults] = useState(1);
  const [ages, setAges] = useState<string[]>([]);
  const [childResult, setChildResult] = useState<{ key: string; quote: WebStayQuote } | null>(null);
  const requestRef = useRef(0);
  const occupancy = category.occupancy ?? [];
  const byOccupancy = occupancy.length > 0;
  // 0 = la persona extra paga lo mismo que la noche; si hay valor, se usa ese.
  const extraPrice =
    category.extra_guest_cents > 0 ? category.extra_guest_cents : category.base_price_cents;
  const maxPeople = Math.max(
    1,
    Math.min(category.max_occupancy || 20, byOccupancy ? maxTierGuests(occupancy) : 20),
  );
  const childAges = ages.map((a) => a.trim()).filter((a) => a !== "").map(Number);
  const agesComplete = childAges.length === ages.length;
  const agesKey = childAges.join(",");
  const quoteKey = `${adults}|${agesKey}`;
  // Solo vale la respuesta de la combinación que se ve en pantalla.
  const childQuote = childResult?.key === quoteKey ? childResult.quote : null;

  // Con menores, el precio exacto lo da la base (tramos de edad del hotel).
  useEffect(() => {
    if (ages.length === 0 || !agesComplete || nights <= 0) return;
    const id = ++requestRef.current;
    const timer = setTimeout(() => {
      void quoteWebStay({
        hotelId,
        categoryId: category.id,
        checkIn: checkin,
        checkOut: checkout,
        adults,
        childAges: agesKey.split(",").map(Number),
      }).then((result) => {
        if (id === requestRef.current) setChildResult({ key: `${adults}|${agesKey}`, quote: result });
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [adults, agesKey, ages.length, agesComplete, nights, hotelId, category.id, checkin, checkout]);

  // Noche por noche, con fin de semana: misma regla que cobra la base (E.130).
  const quote = quotes.find((q) => q.adults === adults);
  const local =
    nights > 0 && checkin && checkout
      ? stayPrice(
          {
            weekdayNight: category.base_price_cents,
            weekdayExtra: category.extra_guest_cents,
            weekendNight: category.weekend_price_cents,
            weekendExtra: category.weekend_extra_guest_cents,
            occupancy,
          },
          checkin,
          checkout,
          adults,
          category.weekend,
          undefined,
          {
            perStayCents: quote?.extras_per_stay_cents ?? 0,
            perNightCents:
              nights > 0 && quote?.extras_per_night_cents ? Math.round(quote.extras_per_night_cents / nights) : 0,
          },
        )
      : null;
  const withChildren = ages.length > 0;
  const childReady = withChildren && agesComplete && childQuote !== null;
  const noPrice = withChildren
    ? childReady && childQuote.ok === false && childQuote.message === "no-price"
    : quote
      ? quote.total_cents === null
      : Boolean(local?.missingTier);
  const total = withChildren
    ? childReady && childQuote.ok
      ? childQuote.totalCents
      : 0
    : (quote?.total_cents ?? local?.total ?? 0);
  // Precio sin promo para el tachado: lo nocturno normal + los extras (la promo no los descuenta).
  const rawNormal = withChildren
    ? childReady && childQuote.ok
      ? childQuote.normalCents
      : null
    : (quote?.normal_cents ?? null);
  const normal =
    rawNormal === null
      ? null
      : withoutPromoCents({
          totalCents: total,
          normalCents: rawNormal,
          extrasPerStayCents: withChildren
            ? childReady && childQuote.ok
              ? childQuote.extrasPerStayCents
              : 0
            : (quote?.extras_per_stay_cents ?? 0),
          extrasPerNightCents: withChildren
            ? childReady && childQuote.ok
              ? childQuote.extrasPerNightCents
              : 0
            : (quote?.extras_per_night_cents ?? 0),
        });
  const promoName = withChildren ? (childReady && childQuote.ok ? childQuote.promoName : null) : (quote?.promo_name ?? null);
  const priceReady = !withChildren || (childReady && childQuote.ok);
  // Detalle (M7): líneas nocturnas locales solo sin menores (con menores el
  // cálculo fino por edad lo hace la base); extras y descuento salen de la cotización.
  const detalleLines = !withChildren && local && !local.missingTier ? local.lines : null;
  const extrasStayCents = withChildren
    ? childReady && childQuote.ok
      ? childQuote.extrasPerStayCents
      : 0
    : (quote?.extras_per_stay_cents ?? 0);
  const extrasNightCents = withChildren
    ? childReady && childQuote.ok
      ? childQuote.extrasPerNightCents
      : 0
    : (quote?.extras_per_night_cents ?? 0);
  const savingsCents = promoSavingsCents({
    totalCents: total,
    normalCents: rawNormal,
    extrasPerStayCents: extrasStayCents,
    extrasPerNightCents: extrasNightCents,
  });
  const setChildren = (count: number) =>
    setAges((current) => Array.from({ length: Math.max(0, count) }, (_, i) => current[i] ?? ""));
  const depositDue =
    depositPercent && depositPercent >= 1 && depositPercent <= 99
      ? Math.min(
          total,
          Math.max(
            Math.round((total * depositPercent) / 100),
            depositMinCents ?? 0,
          ),
        )
      : total;

  // Pantalla de pago por partes (Etapa 1): mismo contenido de hoy, en bloques
  // separados para poder moverlos en las etapas siguientes.
  const pagoResumen = (
    <>
      <div className="flex items-center justify-between border-t border-stone-100 pt-3">
        <span className="text-sm text-stone-600">{t.total}</span>
        <span className="text-lg font-semibold" data-testid="web-booking-total">
          {noPrice ? (
            "—"
          ) : !priceReady ? (
            <span className="text-sm font-normal text-stone-500">{t.calculando}</span>
          ) : (
            <>
              {promoName && normal != null && normal > total && (
                <span className="mr-2 text-sm font-normal text-stone-400 line-through">{formatPesos(normal)}</span>
              )}
              {formatPesos(total)}
            </>
          )}
        </span>
      </div>
      {priceReady && !noPrice && ((detalleLines && detalleLines.length > 0) || extrasStayCents > 0 || extrasNightCents > 0 || savingsCents > 0) && (
        <details className="mt-3 text-sm text-stone-600">
          <summary className="cursor-pointer font-medium text-stone-700">{t.detallePrecio}</summary>
          <ul className="mt-2 space-y-1">
            {(detalleLines ?? []).map((l) => (
              <li key={l.date} className="flex items-center justify-between gap-2">
                <span>
                  {formatDay(l.date)} · {l.weekend ? t.finDeSemana : t.entreSemana}
                  {l.guests !== null ? ` · ${l.guests}` : ""}
                  {l.tierLabel ? ` · ${l.tierLabel}` : ""}
                </span>
                <span>{formatPesos(l.totalCents)}</span>
              </li>
            ))}
          </ul>
          {extrasStayCents > 0 && (
            <p className="mt-1 flex items-center justify-between gap-2">
              <span>{t.extrasPorEstadia}</span>
              <span>{formatPesos(extrasStayCents)}</span>
            </p>
          )}
          {extrasNightCents > 0 && nights > 0 && (
            <p className="flex items-center justify-between gap-2">
              <span>
                {t.extrasPorNoche} · {formatPesos(Math.round(extrasNightCents / nights))} × {nights}
              </span>
              <span>{formatPesos(extrasNightCents)}</span>
            </p>
          )}
          {savingsCents > 0 && (
            <p className="flex items-center justify-between gap-2">
              <span>{t.descuentoPromo}</span>
              <span>−{formatPesos(savingsCents)}</span>
            </p>
          )}
        </details>
      )}
    </>
  );

  const pagoOpciones = (
    <>
      {priceReady && !noPrice && depositDue < total && (
        <div className="space-y-1 text-sm">
          <p className="flex items-center justify-between">
            <span className="text-stone-600">{t.pagasAhora}</span>
            <span className="font-semibold">{formatPesos(depositDue)}</span>
          </p>
          <p className="flex items-center justify-between">
            <span className="text-stone-600">{t.restoEnHotel}</span>
            <span>{formatPesos(total - depositDue)}</span>
          </p>
        </div>
      )}
      {byOccupancy ? (
        <p className="text-xs text-stone-500">
          {t.porNocheSegunPersonas} {tiersSummary(occupancy)}
        </p>
      ) : (
        maxPeople > 1 && (
          <p className="text-xs text-stone-500">
            {t.porPersonaExtra} {formatPesos(extraPrice)} / {t.noche}
          </p>
        )
      )}
    </>
  );

  const pagoAcciones = (
    <>
      {(termsHref || privacyHref) && (
        <p className="text-xs text-stone-600">
          {t.aceptaAlEnviar}{" "}
          {termsHref && (
            <>
              {t.aceptaLos}{" "}
              <a href={termsHref} target="_blank" rel="noopener noreferrer" className="underline">
                {t.terminosYCondiciones}
              </a>
            </>
          )}
          {termsHref && privacyHref ? <> {t.aceptaYLa} </> : null}
          {privacyHref && (
            <>
              {!termsHref ? <>{t.aceptaLa} </> : null}
              <a href={privacyHref} target="_blank" rel="noopener noreferrer" className="underline">
                {t.politicaPrivacidad}
              </a>
            </>
          )}
          .
        </p>
      )}
      {noPrice && (
        <p role="alert" className="text-sm text-red-700">
          {t.sinPrecioPersonas}
        </p>
      )}
      <button
        type="submit"
        disabled={noPrice || preview}
        className="w-full disabled:cursor-not-allowed disabled:opacity-50 rounded-lg bg-[var(--site-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
      >
        {partTexts?.submitLabel ?? t.enviarSolicitud}
      </button>
    </>
  );

  const pagoBlocks: Record<string, ReactNode> = {
    resumen: pagoResumen,
    opciones: pagoOpciones,
    acciones: pagoAcciones,
  };
  const pagoOrder = (pagoParts ?? []).filter((p) => p.visible).map((p) => p.id);
  const pagoRendered = (pagoOrder.length > 0 ? pagoOrder : ["resumen", "opciones", "acciones"]).filter(
    (id) => id in pagoBlocks,
  );

  return (
    <form
      action={submitWebBooking}
      onSubmit={preview ? (e) => e.preventDefault() : undefined}
      className="mt-4 space-y-3"
    >
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="categoryId" value={category.id} />
      <input type="hidden" name="checkIn" value={checkin} />
      <input type="hidden" name="checkOut" value={checkout} />
      <input type="hidden" name="rooms" value="1" />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

      <div className="grid gap-3 sm:grid-cols-2">
        {galeria ? (
          <label className="guest-field">
            <span>{t.nombreCompleto}</span>
            <input
              name="guestName"
              required
              placeholder={t.nombreCompleto}
              className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
            />
          </label>
        ) : (
          <input
            name="guestName"
            required
            placeholder={t.nombreCompleto}
            className="rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
          />
        )}
        {galeria ? (
          <label className="guest-field">
            <span>{t.email}</span>
            <input
              name="guestEmail"
              type="email"
              required
              placeholder={t.email}
              className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
            />
          </label>
        ) : (
          <input
            name="guestEmail"
            type="email"
            required
            placeholder={t.email}
            className="rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
          />
        )}
      </div>
      {galeria ? (
        <label className="guest-field">
          <span>{t.telefono}</span>
          <input
            name="guestPhone"
            placeholder={t.telefono}
            className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
          />
        </label>
      ) : (
        <input
          name="guestPhone"
          placeholder={t.telefono}
          className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm outline-none focus:border-stone-900"
        />
      )}

      {galeria ? (
        <label className="guest-field rounded-lg border border-stone-300 px-3 pb-2">
          <span>{t.cuantasPersonas}</span>
          <input
            type="number"
            name="adults"
            min={1}
            max={maxPeople}
            value={adults}
            onChange={(e) => {
              const next = Math.min(maxPeople, Math.max(1, Number(e.target.value) || 1));
              setAdults(next);
              if (next + ages.length > maxPeople) setChildren(maxPeople - next);
            }}
            className="w-full bg-transparent text-sm outline-none"
          />
        </label>
      ) : (
        <label className="flex items-center justify-between gap-3 rounded-lg border border-stone-300 px-3 py-2.5">
          <span className="text-sm text-stone-700">{t.cuantasPersonas}</span>
          <input
            type="number"
            name="adults"
            min={1}
            max={maxPeople}
            value={adults}
            onChange={(e) => {
              const next = Math.min(maxPeople, Math.max(1, Number(e.target.value) || 1));
              setAdults(next);
              if (next + ages.length > maxPeople) setChildren(maxPeople - next);
            }}
            className="w-16 rounded-lg border border-stone-300 px-2 py-1 text-center text-sm outline-none focus:border-stone-900"
          />
        </label>
      )}
      {maxPeople > 1 &&
        (galeria ? (
          <label className="guest-field rounded-lg border border-stone-300 px-3 pb-2">
            <span>{t.menores}</span>
            <input
              type="number"
              min={0}
              max={Math.max(0, maxPeople - adults)}
              value={ages.length}
              onChange={(e) => setChildren(Math.min(maxPeople - adults, Math.max(0, Number(e.target.value) || 0)))}
              aria-label={t.menores}
              className="w-full bg-transparent text-sm outline-none"
            />
          </label>
        ) : (
          <label className="flex items-center justify-between gap-3 rounded-lg border border-stone-300 px-3 py-2.5">
            <span className="text-sm text-stone-700">{t.menores}</span>
            <input
              type="number"
              min={0}
              max={Math.max(0, maxPeople - adults)}
              value={ages.length}
              onChange={(e) => setChildren(Math.min(maxPeople - adults, Math.max(0, Number(e.target.value) || 0)))}
              aria-label={t.menores}
              className="w-16 rounded-lg border border-stone-300 px-2 py-1 text-center text-sm outline-none focus:border-stone-900"
            />
          </label>
        ))}
      {ages.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {ages.map((age, i) => (
            <input
              key={i}
              type="number"
              name="childAge"
              required
              min={0}
              max={MAX_CHILD_AGE}
              value={age}
              placeholder={t.edadMenor}
              aria-label={`${t.edadMenor} ${i + 1}`}
              onChange={(e) => setAges((current) => current.map((a, j) => (j === i ? e.target.value : a)))}
              className="w-28 rounded-lg border border-stone-300 px-2 py-1.5 text-center text-sm outline-none focus:border-stone-900"
            />
          ))}
        </div>
      )}

      {pagoRendered.map((id) => (
        <div key={id} data-guest-part={id} data-guest-screen="pago">
          {((id === "resumen" && partTexts?.pagoResumenTitle) ||
            (id === "opciones" && partTexts?.pagoOpcionesTitle) ||
            (id === "acciones" && partTexts?.pagoAccionesTitle)) && (
            <h3 className="mb-2 text-sm font-semibold tracking-wide text-stone-600 uppercase">
              {id === "resumen"
                ? partTexts?.pagoResumenTitle
                : id === "opciones"
                  ? partTexts?.pagoOpcionesTitle
                  : partTexts?.pagoAccionesTitle}
            </h3>
          )}
          {pagoBlocks[id]}
        </div>
      ))}
    </form>
  );
}
