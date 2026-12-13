"use client";

import { useState } from "react";

import { stayPrice, type WeekendConfig } from "@/lib/stay-price";
import type { StayQuote } from "@/lib/website";

import { submitWebBooking } from "../actions";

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
  };
  t: Record<string, string>;
  depositPercent?: number | null;
  depositMinCents?: number | null;
  /** Precio con promo de la base por cantidad de personas (E.131). */
  quotes?: StayQuote[];
}) {
  const [adults, setAdults] = useState(1);
  // 0 = la persona extra paga lo mismo que la noche; si hay valor, se usa ese.
  const extraPrice =
    category.extra_guest_cents > 0 ? category.extra_guest_cents : category.base_price_cents;
  // Noche por noche, con fin de semana: misma regla que cobra la base (E.130).
  const quote = quotes.find((q) => q.adults === adults);
  const localTotal =
    nights > 0 && checkin && checkout
      ? stayPrice(
          {
            weekdayNight: category.base_price_cents,
            weekdayExtra: category.extra_guest_cents,
            weekendNight: category.weekend_price_cents,
            weekendExtra: category.weekend_extra_guest_cents,
          },
          checkin,
          checkout,
          adults,
          category.weekend,
        ).total
      : 0;
  const total = quote?.total_cents ?? localTotal;
  const maxPeople = Math.max(1, category.max_occupancy || 20);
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

  return (
    <form action={submitWebBooking} className="mt-4 space-y-3">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="categoryId" value={category.id} />
      <input type="hidden" name="checkIn" value={checkin} />
      <input type="hidden" name="checkOut" value={checkout} />
      <input type="hidden" name="rooms" value="1" />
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

      <label className="flex items-center justify-between gap-3 rounded-lg border border-stone-300 px-3 py-2.5">
        <span className="text-sm text-stone-700">{t.cuantasPersonas}</span>
        <input
          type="number"
          name="adults"
          min={1}
          max={maxPeople}
          value={adults}
          onChange={(e) =>
            setAdults(Math.min(maxPeople, Math.max(1, Number(e.target.value) || 1)))
          }
          className="w-16 rounded-lg border border-stone-300 px-2 py-1 text-center text-sm outline-none focus:border-stone-900"
        />
      </label>

      <div className="flex items-center justify-between border-t border-stone-100 pt-3">
        <span className="text-sm text-stone-600">{t.total}</span>
        <span className="text-lg font-semibold">
          {quote?.promo_name && quote.normal_cents > total && (
            <span className="mr-2 text-sm font-normal text-stone-400 line-through">
              {formatPesos(quote.normal_cents)}
            </span>
          )}
          {formatPesos(total)}
        </span>
      </div>
      {depositDue < total && (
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
      {maxPeople > 1 && (
        <p className="text-xs text-stone-500">
          {t.porPersonaExtra} {formatPesos(extraPrice)} / {t.noche}
        </p>
      )}

      <button
        type="submit"
        className="w-full rounded-lg bg-[var(--site-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--site-text)] transition-transform hover:-translate-y-0.5"
      >
        {t.enviarSolicitud}
      </button>
    </form>
  );
}
