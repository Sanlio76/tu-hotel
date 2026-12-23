"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { MAX_CHILD_AGE } from "@/lib/occupancy";
import { stayPrice, type NightPrices, type WeekendConfig } from "@/lib/stay-price";

import { quoteNewBooking, type NewBookingQuote } from "../actions";

const fieldClass =
  "mt-1 block min-h-[var(--res-control-h,44px)] w-full rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20";

const pesos = (cents: number) =>
  (cents / 100).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const formatDay = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const formatShortDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS_SHORT[m - 1]}` : iso;
};

function diffDaysIso(from: string, to: string): number {
  const a = Date.parse(`${from}T12:00:00Z`);
  const b = Date.parse(`${to}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

type StayMeta = {
  checkIn: string;
  checkOut: string;
  roomIds: string[];
  adults: number;
  children: number;
  guestName: string;
};

type GuestsPriceContextValue = {
  adults: number;
  setAdults: (n: number) => void;
  ages: string[];
  setChildrenCount: (n: number) => void;
  setAge: (index: number, value: string) => void;
  hasChildBands: boolean;
};

const GuestsPriceContext = createContext<GuestsPriceContextValue | null>(null);

function useGuestsPriceContext(): GuestsPriceContextValue {
  const ctx = useContext(GuestsPriceContext);
  if (!ctx) throw new Error("GuestsCountFields debe estar dentro de GuestsAndPriceProvider");
  return ctx;
}

/** Campos de personas (adultos/menores/edades) dentro de la tarjeta «Estadía». */
export function GuestsCountFields() {
  const { adults, setAdults, ages, setChildrenCount, setAge, hasChildBands } =
    useGuestsPriceContext();
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-stone-700">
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
        <label className="text-sm font-medium text-stone-700">
          Menores
          <input
            name="children"
            type="number"
            min="0"
            max="10"
            value={ages.length}
            onChange={(e) => setChildrenCount(Number(e.target.value) || 0)}
            className={fieldClass}
          />
        </label>
      </div>
      {ages.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-stone-700">
            Edad de cada menor (0 a {MAX_CHILD_AGE} años)
          </legend>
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
                onChange={(e) => setAge(i, e.target.value)}
                aria-label={`Edad del menor ${i + 1}`}
                className="mt-1 min-h-[var(--res-control-h,44px)] w-20 rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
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
    </div>
  );
}

/**
 * Precio en vivo de «Nueva reserva» (Paquete 23) con el resumen al costado
 * en computadora (etapa 7): el proveedor escucha el formulario completo
 * (fechas/habitaciones viven en otros campos) y cotiza con la misma RPC de
 * siempre; la columna del formulario llega por `children` y el resumen
 * (con el hidden `newBookingTotalCents` único y el `data-testid` del total)
 * se dibuja en el aside, junto al pago ahora y el botón de crear.
 */
export function GuestsAndPriceProvider({
  hotelId,
  initialAdults,
  initialAges,
  initialChildren,
  hasChildBands,
  weekendConfig,
  roomsPricing = [],
  roomCodes = [],
  paymentSlot,
  submitSlot,
  children,
}: {
  hotelId: string;
  initialAdults: number;
  initialAges: number[];
  initialChildren: number;
  hasChildBands: boolean;
  weekendConfig?: WeekendConfig;
  roomsPricing?: Array<{ roomId: string; prices: NightPrices }>;
  roomCodes?: Array<{ id: string; code: string }>;
  paymentSlot?: ReactNode;
  submitSlot?: ReactNode;
  children: ReactNode;
}) {
  const [adults, setAdults] = useState(initialAdults);
  const [ages, setAges] = useState<string[]>(() => {
    const count = Math.max(initialAges.length, initialChildren);
    return Array.from({ length: count }, (_, i) => (initialAges[i] !== undefined ? String(initialAges[i]) : ""));
  });
  const [quote, setQuote] = useState<NewBookingQuote | null>(null);
  const [stayMeta, setStayMeta] = useState<StayMeta | null>(null);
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
      children: Number(data.get("children") ?? 0),
      guestName: String(data.get("guestName") ?? ""),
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

  const setChildrenCount = (count: number) =>
    setAges((current) => {
      const n = Math.min(10, Math.max(0, count));
      return Array.from({ length: n }, (_, i) => current[i] ?? "");
    });
  const setAge = (index: number, value: string) =>
    setAges((current) => current.map((a, j) => (j === index ? value : a)));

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
  const nights = stayMeta ? diffDaysIso(stayMeta.checkIn, stayMeta.checkOut) : 0;
  const baseNightsCents = quoteOk
    ? quoteOk.totalCents - extrasStayCents - extrasNightCents * nights + promoSavings
    : 0;
  const roomLabel = stayMeta
    ? stayMeta.roomIds.length > 0
      ? stayMeta.roomIds
          .map((id) => roomCodes.find((r) => r.id === id)?.code ?? "?")
          .join(", ")
      : (quoteOk?.autoRoomCode ?? "")
    : "";

  const ctx: GuestsPriceContextValue = {
    adults,
    setAdults,
    ages,
    setChildrenCount,
    setAge,
    hasChildBands,
  };

  return (
    <GuestsPriceContext.Provider value={ctx}>
      <div ref={rootRef}>
        {/* Total en centavos para el bloque «Registrar pago ahora» (M12). */}
        <input
          type="hidden"
          name="newBookingTotalCents"
          value={quoteOk ? quoteOk.totalCents : 0}
        />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">{children}</div>

          <aside className="space-y-4 lg:sticky lg:top-4">
            <section
              aria-label="Resumen"
              className="rounded-[var(--res-radius-card,18px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] p-4 shadow-sm"
            >
              <h2 className="res-display text-xl font-extrabold text-[var(--res-ink,#1C2624)]">
                Resumen
              </h2>
              <div aria-live="polite" className="mt-2 text-sm">
                {stayMeta && stayMeta.guestName ? (
                  <p className="font-medium text-[var(--res-ink,#1C2624)]">{stayMeta.guestName}</p>
                ) : null}
                {stayMeta && stayMeta.checkIn && stayMeta.checkOut ? (
                  <p className="text-[var(--res-muted,#5C6663)]">
                    {formatShortDay(stayMeta.checkIn)} → {formatShortDay(stayMeta.checkOut)}
                    {roomLabel ? ` · Hab. ${roomLabel}` : ""}
                  </p>
                ) : null}
                {stayMeta && (
                  <p className="text-[var(--res-muted,#5C6663)]">
                    {stayMeta.adults} {stayMeta.adults === 1 ? "adulto" : "adultos"}
                    {stayMeta.children > 0
                      ? ` · ${stayMeta.children} ${stayMeta.children === 1 ? "menor" : "menores"}`
                      : ""}
                  </p>
                )}
                {quote === null || (quote.ok === false && quote.message === "") ? (
                  <p className="mt-2 text-[var(--res-muted,#5C6663)]">
                    Elegí fechas y habitación para ver el precio.
                  </p>
                ) : quote.ok === false ? (
                  <p role="alert" className="mt-2 text-red-700">
                    {quote.message}
                  </p>
                ) : (
                  <div className="mt-2 space-y-1">
                    <p className="flex items-baseline justify-between gap-3 border-b border-[var(--res-line,#E4E4DF)] py-1.5">
                      <span className="text-[var(--res-muted,#5C6663)]">
                        {nights} {nights === 1 ? "noche" : "noches"}
                      </span>
                      <span className="font-semibold tabular-nums">{pesos(baseNightsCents)}</span>
                    </p>
                    <p className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className="font-semibold text-[var(--res-ink,#1C2624)]">Total</span>
                      <span
                        data-testid="new-booking-total"
                        className="text-base font-bold tabular-nums text-[var(--res-accent,#134E48)]"
                      >
                        {quote.rooms.some((r) => r.promoName) && quote.withoutPromoCents > quote.totalCents && (
                          <span className="mr-2 text-sm font-normal text-stone-400 line-through">
                            {pesos(quote.withoutPromoCents)}
                          </span>
                        )}
                        {pesos(quote.totalCents)}
                      </span>
                    </p>
                    {quote.autoRoomCode && (
                      <p className="text-xs text-[var(--res-muted,#5C6663)]">
                        Asignación automática: habitación {quote.autoRoomCode}
                      </p>
                    )}
                    {quote.rooms.some((r) => r.promoName) && (
                      <p className="text-xs text-[var(--res-muted,#5C6663)]">
                        Con promo: {quote.rooms.filter((r) => r.promoName).map((r) => `${r.code} · ${r.promoName}`).join(", ")}
                      </p>
                    )}
                    {hasDetalle && (
                      <div className="space-y-1 border-t border-[var(--res-line,#E4E4DF)] pt-2 text-xs text-[var(--res-muted,#5C6663)]">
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
            </section>

            {paymentSlot}
            {submitSlot}
          </aside>
        </div>
      </div>
    </GuestsPriceContext.Provider>
  );
}
