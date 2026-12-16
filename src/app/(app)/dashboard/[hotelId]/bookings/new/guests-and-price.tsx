"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { MAX_CHILD_AGE } from "@/lib/occupancy";
import { stayPrice, type NightPrices, type WeekendConfig } from "@/lib/stay-price";

import { quoteNewBooking, type NewBookingQuote } from "../actions";

const fieldClass =
  "mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900";

const pesos = (cents: number) =>
  (cents / 100).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const formatDay = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

/**
 * Adultos, menores con su edad y precio en vivo de «Nueva reserva» (Paquete
 * 23). El precio lo calcula la base con la misma función que cobra.
 */
export function GuestsAndPrice({
  hotelId,
  initialAdults,
  initialAges,
  initialChildren,
  hasChildBands,
  weekendConfig,
  roomsPricing = [],
}: {
  hotelId: string;
  initialAdults: number;
  initialAges: number[];
  initialChildren: number;
  hasChildBands: boolean;
  weekendConfig?: WeekendConfig;
  roomsPricing?: Array<{ roomId: string; prices: NightPrices }>;
}) {
  const [adults, setAdults] = useState(initialAdults);
  const [ages, setAges] = useState<string[]>(() => {
    const count = Math.max(initialAges.length, initialChildren);
    return Array.from({ length: count }, (_, i) => (initialAges[i] !== undefined ? String(initialAges[i]) : ""));
  });
  const [quote, setQuote] = useState<NewBookingQuote | null>(null);
  const [stayMeta, setStayMeta] = useState<{ checkIn: string; checkOut: string; roomIds: string[]; adults: number } | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    const form = rootRef.current?.closest("form");
    if (!form) return;
    const data = new FormData(form);
    const childAges = data
      .getAll("childAge")
      .map((v) => String(v).trim())
      .filter((v) => v !== "")
      .map(Number);
    const id = ++requestRef.current;
    setLoading(true);
    setStayMeta({
      checkIn: String(data.get("checkIn") ?? ""),
      checkOut: String(data.get("checkOut") ?? ""),
      roomIds: data.getAll("roomId").map(String),
      adults: Number(data.get("adults") ?? 1),
    });
    const roomMode = String(data.get("roomMode") ?? "manual");
    const result = await quoteNewBooking({
      hotelId,
      checkIn: String(data.get("checkIn") ?? ""),
      checkOut: String(data.get("checkOut") ?? ""),
      roomIds: roomMode === "auto" ? [] : data.getAll("roomId").map(String),
      autoCategoryId: roomMode === "auto" ? String(data.get("categoryId") ?? "") || undefined : undefined,
      adults: Number(data.get("adults") ?? 1),
      childAges,
    });
    if (id !== requestRef.current) return;
    setLoading(false);
    setQuote(result);
  }, [hotelId]);

  // Fechas y habitaciones viven en otros campos del mismo formulario.
  useEffect(() => {
    const form = rootRef.current?.closest("form");
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 300);
    };
    form.addEventListener("input", onChange);
    form.addEventListener("change", onChange);
    timer = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(timer);
      form.removeEventListener("input", onChange);
      form.removeEventListener("change", onChange);
    };
  }, [refresh]);

  const setChildren = (count: number) =>
    setAges((current) => {
      const n = Math.min(10, Math.max(0, count));
      return Array.from({ length: n }, (_, i) => current[i] ?? "");
    });

  // Detalle (M7): líneas nocturnas solo con una habitación y sin menores
  // (con menores el cálculo fino por edad lo hace la base y no se duplica acá).
  const quoteOk = quote !== null && quote.ok ? quote : null;
  const singlePricing =
    quoteOk && stayMeta && stayMeta.roomIds.length === 1
      ? roomsPricing.find((r) => r.roomId === stayMeta.roomIds[0])
      : undefined;
  const priced =
    quoteOk && singlePricing && stayMeta && weekendConfig && ages.length === 0
      ? stayPrice(
          singlePricing.prices,
          stayMeta.checkIn,
          stayMeta.checkOut,
          quoteOk.byGuests ? stayMeta.adults : null,
          weekendConfig,
        )
      : null;
  const nightLines = priced && !priced.missingTier ? priced.lines : null;
  const extrasStayCents = quoteOk ? quoteOk.rooms.reduce((s, r) => s + r.extrasPerStayCents, 0) : 0;
  const extrasNightCents = quoteOk ? quoteOk.rooms.reduce((s, r) => s + r.extrasPerNightCents, 0) : 0;
  const promoSavings = quoteOk ? Math.max(0, quoteOk.withoutPromoCents - quoteOk.totalCents) : 0;
  const hasDetalle =
    quoteOk !== null &&
    ((nightLines && nightLines.length > 0) || extrasStayCents > 0 || extrasNightCents > 0 || promoSavings > 0);

  return (
    <div ref={rootRef} className="space-y-3">
      {/* Total en centavos para el bloque «Registrar pago ahora» (M12). */}
      <input
        type="hidden"
        name="newBookingTotalCents"
        value={quoteOk ? quoteOk.totalCents : 0}
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs text-stone-600">
          Adultos
          <input
            name="adults"
            type="number"
            min="1"
            max="20"
            value={adults}
            onChange={(e) => setAdults(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
            className={fieldClass}
          />
        </label>
        <label className="text-xs text-stone-600">
          Menores
          <input
            name="children"
            type="number"
            min="0"
            max="10"
            value={ages.length}
            onChange={(e) => setChildren(Number(e.target.value) || 0)}
            className={fieldClass}
          />
        </label>
      </div>
      {ages.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="text-xs text-stone-600">Edad de cada menor (0 a {MAX_CHILD_AGE} años)</legend>
          <div className="flex flex-wrap gap-2">
            {ages.map((age, i) => (
              <input
                key={i}
                name="childAge"
                type="number"
                min="0"
                max={MAX_CHILD_AGE}
                required={hasChildBands}
                value={age}
                onChange={(e) => setAges((current) => current.map((a, j) => (j === i ? e.target.value : a)))}
                aria-label={`Edad del menor ${i + 1}`}
                className="w-20 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            ))}
          </div>
          {!hasChildBands && (
            <p className="text-xs text-amber-700">
              El hotel no cargó precios por edad: los menores no cambian el precio.
            </p>
          )}
        </fieldset>
      )}

      <div aria-live="polite" className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-sm">
        {quote === null || (quote.ok === false && quote.message === "") ? (
          <p className="text-stone-500">Elegí fechas y habitación para ver el precio.</p>
        ) : quote.ok === false ? (
          <p role="alert" className="text-red-700">
            {quote.message}
          </p>
        ) : (
          <div className="space-y-1">
            <p className="flex items-center justify-between">
              <span className="text-stone-600">Total de la estadía</span>
              <span data-testid="new-booking-total" className="text-base font-semibold">
                {quote.rooms.some((r) => r.promoName) && quote.withoutPromoCents > quote.totalCents && (
                  <span className="mr-2 text-sm font-normal text-stone-400 line-through">
                    {pesos(quote.withoutPromoCents)}
                  </span>
                )}
                {pesos(quote.totalCents)}
              </span>
            </p>
            {quote.autoRoomCode && (
              <p className="text-xs text-stone-500">Asignación automática: habitación {quote.autoRoomCode}</p>
            )}
            {quote.rooms.some((r) => r.promoName) && (
              <p className="text-xs text-stone-500">
                Con promo: {quote.rooms.filter((r) => r.promoName).map((r) => `${r.code} · ${r.promoName}`).join(", ")}
              </p>
            )}
            {hasDetalle && (
              <div className="space-y-1 border-t border-stone-200 pt-2 text-xs text-stone-600">
                <p className="font-medium text-stone-700">Detalle del precio</p>
                {nightLines &&
                  nightLines.map((l) => (
                    <p key={l.date} className="flex items-center justify-between gap-2">
                      <span>
                        {formatDay(l.date)} · {l.weekend ? "Fin de semana" : "Entre semana"}
                        {l.guests !== null ? ` · ${l.guests} ${l.guests === 1 ? "persona" : "personas"}` : ""}
                        {l.tierLabel ? ` · ${l.tierLabel}` : ""}
                      </span>
                      <span>{pesos(l.totalCents)}</span>
                    </p>
                  ))}
                {extrasStayCents > 0 && (
                  <p className="flex items-center justify-between gap-2">
                    <span>Extras por estadía</span>
                    <span>{pesos(extrasStayCents)}</span>
                  </p>
                )}
                {extrasNightCents > 0 && nightLines && nightLines.length > 0 && (
                  <p className="flex items-center justify-between gap-2">
                    <span>
                      Extras por noche · {pesos(Math.round(extrasNightCents / nightLines.length))} ×{" "}
                      {nightLines.length}
                    </span>
                    <span>{pesos(extrasNightCents)}</span>
                  </p>
                )}
                {promoSavings > 0 && (
                  <p className="flex items-center justify-between gap-2">
                    <span>Descuento promo</span>
                    <span>−{pesos(promoSavings)}</span>
                  </p>
                )}
              </div>
            )}
            {!quote.byGuests && quote.rooms.length > 1 && (
              <p className="text-xs text-amber-700">
                Con varias habitaciones el precio no suma personas. Para cobrar por personas, hacé una reserva por
                habitación.
              </p>
            )}
            {loading && <p className="text-xs text-stone-400">Actualizando…</p>}
          </div>
        )}
      </div>
    </div>
  );
}
