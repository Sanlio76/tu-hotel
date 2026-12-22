import Link from "next/link";

import {
  bricolage,
  inter,
} from "@/app/(app)/dashboard/[hotelId]/reception/fonts";
import "@/app/(app)/dashboard/[hotelId]/reception/reception-tokens.css";
import {
  checkIn,
  issueChargePin,
  whatsappStayPin,
  markAllGuestsArrived,
  markGuestArrival,
} from "@/app/(app)/dashboard/[hotelId]/reception/actions";
import { accountSummary } from "@/lib/booking-account";
import { formatStayRange } from "@/lib/date-format";
import { titleCaseName } from "@/lib/format";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/website";
import { Alert } from "@/components/ui/alert";
import { ActionBar } from "@/components/ui/action-bar";
import { buttonClass } from "@/components/ui/button";
import { RoomNumber } from "@/components/ui/room-number";

import { MobileScanner } from "./mobile-scanner";

type MobileBooking = {
  id: string;
  code: string;
  status: string;
  check_in: string;
  check_out: string;
  total_cents: number;
  adults: number;
  children: number;
  guests: { full_name: string } | { full_name: string }[] | null;
  booking_rooms: Array<{ rooms: { code: string } | { code: string }[] | null }>;
  booking_guests: Array<{
    id: string;
    position: number;
    full_name: string;
    arrived_at: string | null;
  }>;
  payments: Array<{ amount_cents: number }>;
  booking_charges: Array<{ amount_cents: number; voided_at: string | null }>;
};

const SELECT =
  "id, code, status, check_in, check_out, total_cents, adults, children, guests(full_name), booking_rooms(rooms(code)), booking_guests(id, position, full_name, arrived_at), payments(amount_cents), booking_charges(amount_cents, voided_at)";

function roomCodes(b: MobileBooking): string {
  const codes: string[] = [];
  for (const line of b.booking_rooms ?? []) {
    const room = Array.isArray(line.rooms) ? line.rooms[0] : line.rooms;
    if (room?.code) codes.push(room.code);
  }
  return codes.join(", ") || "—";
}

function guestName(b: MobileBooking): string {
  const g = Array.isArray(b.guests) ? b.guests[0] : b.guests;
  return g?.full_name ?? "—";
}

const cardClass =
  "rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] p-4 shadow-sm";
const sectionTitleClass =
  "text-xs font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase";
const primaryBtnClass =
  "flex min-h-[var(--rec-primary-h,56px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2";

/**
 * Recepción móvil: pantalla liviana para el celular del mostrador. Escanea el
 * pase del huésped (o busca por código), valida las llegadas y emite el PIN,
 * sin cargar el panel de escritorio. La presentación sigue las láminas de
 * la etapa 5 («Escanear pase» y «Llegada»); acciones y permisos no cambian.
 */
export default async function MobileReceptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string; code?: string; pin?: string; reissued?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok, code, pin, reissued } = await searchParams;

  const hotel = await requirePermission(hotelId, "reception", "view");
  const canOperate = can(hotel.permissions, "reception", "operate");

  const supabase = await createClient();
  const today = hotelToday(hotel.timezone);

  const { data: settingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const chargeRequiresPin =
    ((settingsRow?.settings ?? {}) as { pos_charge_requires_pin?: boolean | null })
      .pos_charge_requires_pin ?? false;

  const { data: arrivalsData } = await supabase
    .from("bookings")
    .select(SELECT)
    .eq("hotel_id", hotelId)
    .eq("status", "confirmed")
    .eq("check_in", today)
    .order("code", { ascending: true });
  const arrivals = (arrivalsData ?? []) as unknown as MobileBooking[];

  let searched: MobileBooking | null = null;
  if (code?.trim()) {
    const { data } = await supabase
      .from("bookings")
      .select(SELECT)
      .eq("hotel_id", hotelId)
      .eq("code", code.trim())
      .maybeSingle();
    searched = (data ?? null) as unknown as MobileBooking | null;
  }

  const searchedGuests = [...(searched?.booking_guests ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const arrivedCount = searchedGuests.filter((g) => g.arrived_at).length;
  const searchedBalance = searched ? accountSummary(searched).balanceCents : 0;
  const searchedBadge = searched
    ? searched.status === "checked_in"
      ? "EN CASA"
      : searched.status === "confirmed"
        ? "POR LLEGAR"
        : searched.status.toUpperCase()
    : "";
  const showAllArrivedFooter =
    searched !== null &&
    canOperate &&
    searched.status === "confirmed" &&
    searchedGuests.length > 0 &&
    arrivedCount < searchedGuests.length;

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} reception-scope mx-auto w-full max-w-xl space-y-4 px-4 py-6 pb-28`}
    >
      <header className="flex items-center gap-3">
        <Link
          href={`/dashboard/${hotelId}/reception`}
          aria-label="Volver a Recepción"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] text-[var(--rec-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 6-6 6 6 6" />
          </svg>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="rec-display text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
            {searched ? "Llegada" : "Escanear pase"}
          </h1>
          {!searched && (
            <p className="text-sm text-[var(--rec-muted,#5C6663)]">
              {hotel.hotelName} · Escaneá el pase y validá la llegada en segundos.
            </p>
          )}
        </div>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}
      {reissued && canOperate && (
        <form action={whatsappStayPin}>
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={reissued} />
          <button
            type="submit"
            className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 font-semibold text-stone-800"
          >
            Enviar enlace de «Mi estadía» por WhatsApp
          </button>
        </form>
      )}

      {pin && canOperate && (
        <section className="rounded-2xl border border-brand-200 bg-brand-50 p-5 text-center">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Código para cargos a la habitación
          </p>
          <p className="mt-2 font-mono text-4xl font-bold tracking-[0.3em]">{pin}</p>
          <p className="mt-2 text-sm text-stone-600">
            Entregalo al titular: se lo van a pedir para cargar consumos
            (también por teléfono).
          </p>
          <Link
            href={`/dashboard/${hotelId}/reception/movil${code ? `?code=${encodeURIComponent(code)}` : ""}`}
            className="mt-3 inline-block text-xs text-stone-500 underline"
          >
            Cerrar tarjeta
          </Link>
        </section>
      )}

      {!searched && <MobileScanner hotelId={hotelId} />}

      {code?.trim() && !searched && (
        <Alert tone="warning">
          No encontramos una reserva con el código «{code.trim()}» en este hotel.
        </Alert>
      )}

      {searched && (
        <div className="space-y-3">
          <section aria-label="Pase leído" className={cardClass}>
            <h2 className={sectionTitleClass}>Pase leído · {searchedBadge}</h2>
            <div className="mt-3 flex items-center gap-3">
              <RoomNumber label={roomCodes(searched)} />
              <div className="min-w-0">
                <p className="rec-display text-xl font-extrabold text-[var(--rec-ink,#1C2624)]">
                  {titleCaseName(guestName(searched))}
                </p>
                <p className="text-[13px] text-[var(--rec-muted,#5C6663)]">
                  {formatStayRange(searched.check_in, searched.check_out)} ·{" "}
                  {searched.adults + searched.children}{" "}
                  {searched.adults + searched.children === 1 ? "persona" : "personas"} ·{" "}
                  {searched.code}
                </p>
              </div>
            </div>
            <p
              className={`mt-2 text-sm font-semibold ${
                searchedBalance > 0
                  ? "text-[var(--rec-debt,#9A3B12)]"
                  : searchedBalance < 0
                    ? "text-[var(--rec-block-ink,#8A2414)]"
                    : "text-[var(--rec-ink,#1C2624)]"
              }`}
            >
              {searchedBalance > 0
                ? `Debe ${pesos(searchedBalance)}`
                : searchedBalance < 0
                  ? `Cobrado de más ${pesos(-searchedBalance)}`
                  : "Pagado"}
            </p>
          </section>

          {searched.status === "confirmed" && searchedGuests.length > 0 && (
            <>
              <section aria-label="Llegadas" className={cardClass}>
                <h2 className={sectionTitleClass}>
                  {arrivedCount} DE {searchedGuests.length} LLEGARON
                </h2>
                <ul className="mt-1 divide-y divide-[var(--rec-line,#E4E4DF)]">
                  {searchedGuests.map((guest) => (
                    <li
                      key={guest.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-sm"
                    >
                      <span className="min-w-0 truncate font-medium text-[var(--rec-ink,#1C2624)]">
                        {guest.full_name}
                        {guest.arrived_at ? (
                          <span aria-hidden="true" className="text-[var(--rec-accent,#134E48)]">
                            {" "}
                            ✓
                          </span>
                        ) : null}
                      </span>
                      {canOperate && (
                        <form action={markGuestArrival} className="shrink-0">
                          <input type="hidden" name="hotelId" value={hotelId} />
                          <input type="hidden" name="guestId" value={guest.id} />
                          <input type="hidden" name="bookingCode" value={searched.code} />
                          <input type="hidden" name="returnTo" value="movil" />
                          <input
                            type="hidden"
                            name="arrived"
                            value={guest.arrived_at ? "0" : "1"}
                          />
                          <button
                            type="submit"
                            className={`min-h-11 rounded-[var(--rec-radius-btn,12px)] px-4 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                              guest.arrived_at
                                ? "bg-[var(--rec-accent-soft,#E7EFED)] text-[var(--rec-accent,#134E48)]"
                                : "border border-[var(--rec-accent,#134E48)] bg-white text-[var(--rec-accent,#134E48)]"
                            }`}
                          >
                            {guest.arrived_at ? "Desmarcar" : "Llegó"}
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
              <Link
                href={`/dashboard/${hotelId}/reception/movil`}
                className={`${buttonClass("accentOutline", "touch")} w-full`}
              >
                Escanear otro pase
              </Link>
            </>
          )}

          {searched.status === "confirmed" && searchedGuests.length === 0 && canOperate && (
            <form action={checkIn}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={searched.id} />
              <input type="hidden" name="bookingCode" value={searched.code} />
              <input type="hidden" name="returnTo" value="movil" />
              <button type="submit" className={primaryBtnClass}>
                Hacer check-in
              </button>
            </form>
          )}

          {searched.status === "checked_in" && chargeRequiresPin && canOperate && (
            <form action={issueChargePin} className={`${cardClass} space-y-2`}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={searched.id} />
              <input type="hidden" name="bookingCode" value={searched.code} />
              <input type="hidden" name="returnTo" value="movil" />
              <input
                name="reason"
                required
                minLength={3}
                maxLength={200}
                aria-label="Motivo de la reemisión"
                placeholder="Motivo (ej. perdió la tarjeta)"
                className="min-h-[var(--rec-control-h,44px)] w-full rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-base text-[var(--rec-ink,#1C2624)] outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
              />
              <button
                type="submit"
                className={`${buttonClass("accentOutline", "touch")} w-full`}
              >
                Reemitir código de cargo
              </button>
            </form>
          )}
        </div>
      )}

      {!searched && (
        <>
          <section className="space-y-2">
            <h2 className={sectionTitleClass}>Llegan hoy ({arrivals.length})</h2>
            {arrivals.length === 0 ? (
              <p className="rounded-[var(--rec-radius-card,18px)] border border-dashed border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] p-4 text-sm text-[var(--rec-muted,#5C6663)]">
                Todavía no hay llegadas para hoy. Escaneá el pase del huésped cuando llegue.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--rec-line,#E4E4DF)] overflow-hidden rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] shadow-sm">
                {arrivals.map((b) => (
                  <li key={b.id}>
                    <Link
                      href={`/dashboard/${hotelId}/reception/movil?code=${encodeURIComponent(b.code)}`}
                      className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
                    >
                      <RoomNumber label={roomCodes(b)} />
                      <span className="min-w-0 flex-1 truncate font-bold text-[var(--rec-ink,#1C2624)]">
                        {titleCaseName(guestName(b))}
                      </span>
                      <span className="shrink-0 text-xs text-[var(--rec-muted,#5C6663)]">
                        {(b.booking_guests ?? []).filter((g) => g.arrived_at).length} de{" "}
                        {(b.booking_guests ?? []).length}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-center">
            <Link
              href={`/dashboard/${hotelId}/reception`}
              className="text-sm text-stone-500 underline"
            >
              Abrir la Recepción de escritorio
            </Link>
          </p>
        </>
      )}

      {showAllArrivedFooter && searched && (
        <ActionBar>
          <form action={markAllGuestsArrived} className="w-full">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="bookingId" value={searched.id} />
            <input type="hidden" name="bookingCode" value={searched.code} />
            <input type="hidden" name="returnTo" value="movil" />
            <button type="submit" className={primaryBtnClass}>
              Llegaron todos ({searchedGuests.length - arrivedCount})
            </button>
          </form>
        </ActionBar>
      )}
    </div>
  );
}
