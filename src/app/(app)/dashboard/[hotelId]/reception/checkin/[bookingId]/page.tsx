import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { hotelToday } from "@/lib/hotel-today";
import { accountSummary } from "@/lib/booking-account";
import { currentLines } from "@/lib/booking-lines";
import { formatStayRange } from "@/lib/date-format";
import { titleCaseName } from "@/lib/format";
import { suggestedCheckinDepositCents } from "@/lib/payment-registration";
import { qrDataURL } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/website";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { ActionBar } from "@/components/ui/action-bar";
import { RoomNumber } from "@/components/ui/room-number";

import { whatsappStayPin } from "../../actions";
import { CheckInForm } from "../../checkin-form";
import { CheckinPeople } from "../../checkin-people";
import { CopyCheckinLink } from "../../copy-checkin-link";
import { bricolage, inter } from "../../fonts";
import { PinCard } from "../../pin-card";
import "../../reception-tokens.css";

const METHODS = [
  { value: "cash", label: "Efectivo" },
  { value: "debit", label: "Débito" },
  { value: "credit", label: "Crédito" },
  { value: "transfer", label: "Transferencia" },
  { value: "qr", label: "QR" },
  { value: "other", label: "Otro" },
];

const SELECT =
  "id, guest_id, code, check_in, check_out, status, total_cents, invoice_number, adults, children, checkin_token, guests(full_name, phone), booking_rooms(id, room_id, check_in, check_out, status, rooms(code)), payments(amount_cents), booking_charges(amount_cents, voided_at), booking_guests(id, position, full_name, document_type, document_number, arrived_at)";

type Booking = {
  id: string;
  code: string;
  check_in: string;
  check_out: string;
  status: string;
  total_cents: number;
  adults: number;
  children: number;
  checkin_token: string | null;
  guests: { full_name: string; phone: string | null } | null;
  booking_rooms: Array<{
    id: string;
    room_id: string;
    check_in: string;
    check_out: string;
    status: string;
    rooms: { code: string } | null;
  }>;
  payments: Array<{ amount_cents: number }>;
  booking_charges: Array<{ amount_cents: number; voided_at: string | null }>;
  booking_guests: Array<{
    id: string;
    position: number;
    full_name: string;
    document_number: string | null;
    arrived_at: string | null;
  }>;
};

const cardClass =
  "rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] p-4 shadow-sm";
const sectionTitleClass =
  "text-xs font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase";

/**
 * Pantalla propia de check-in (etapa 2): personas, pago de la seña y
 * portal del huésped, con las acciones actuales sin cambios de reglas.
 * Tras el check-in vuelve la vista «Check-in hecho» con el PIN.
 */
export default async function CheckinPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string; bookingId: string }>;
  searchParams: Promise<{
    pin?: string;
    hecho?: string;
    ok?: string;
    error?: string;
    tab?: string;
  }>;
}) {
  const { hotelId, bookingId } = await params;
  const { pin, hecho, ok, error, tab } = await searchParams;
  const hotel = await requirePermission(hotelId, "reception", "view");
  const canOperate = can(hotel.permissions, "reception", "operate");
  const canPay = can(hotel.permissions, "payments", "create");

  const supabase = await createClient();
  const { data } = await supabase
    .from("bookings")
    .select(SELECT)
    .eq("id", bookingId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  const booking = (data ?? null) as Booking | null;
  if (!booking) notFound();

  const today = hotelToday(hotel.timezone);
  const roomLabel =
    currentLines(booking.booking_rooms, today)
      .map((line) => line.rooms?.code ?? "?")
      .join(", ") || "—";
  const guestName = titleCaseName(booking.guests?.full_name) || "—";
  const people = booking.adults + booking.children;
  const backTab = tab === "pronto" || tab === "salidas" || tab === "en-casa" ? tab : "llegadas";
  const backHref = `/dashboard/${hotelId}/reception?tab=${backTab}&code=${encodeURIComponent(booking.code)}`;

  const scopeClass = `${inter.variable} ${bricolage.variable} reception-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`;

  if (pin && hecho === "1") {
    return (
      <div className={scopeClass}>
        <PinCard
          pin={pin}
          hotelName={hotel.hotelName}
          variant="success"
          guestLine={`${guestName} · habitación ${roomLabel}`}
          extraFooter={
            <form action={whatsappStayPin}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={booking.id} />
              <Button type="submit" variant="accentOutline" size="touch">
                Enviar por WhatsApp
              </Button>
            </form>
          }
        />
        <div className="mx-auto mt-6 w-full max-w-sm">
          <Link
            href={`/dashboard/${hotelId}/reception?tab=en-casa&code=${encodeURIComponent(booking.code)}`}
            className={`${buttonClass("primary", "touch")} w-full`}
          >
            Volver a Recepción
          </Link>
        </div>
      </div>
    );
  }

  if (booking.status !== "confirmed") {
    // La primera llegada pasa la reserva a «En casa»: al volver de una
    // acción de esta pantalla (p. ej. guardar personas) los avisos no se
    // pierden en el rebote a la lista.
    const backQuery = new URLSearchParams({ tab: backTab, code: booking.code });
    if (ok) backQuery.set("ok", ok);
    if (error) backQuery.set("error", error);
    if (pin) backQuery.set("pin", pin);
    redirect(`/dashboard/${hotelId}/reception?${backQuery.toString()}`);
  }

  const { data: hotelSettingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const depositPercent =
    ((hotelSettingsRow?.settings ?? {}) as { deposit_percent?: number | null })
      .deposit_percent ?? null;

  const summary = accountSummary(booking);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `https://${host}` : "";
  const stayPath = booking.checkin_token
    ? `/h/${hotel.hotelSlug}/mi-estadia/${booking.checkin_token}`
    : null;
  const checkinPath = booking.checkin_token
    ? `/h/${hotel.hotelSlug}/checkin/${booking.checkin_token}`
    : null;
  const stayQr = stayPath ? await qrDataURL(`${origin}${stayPath}`) : null;

  return (
    <div className={scopeClass}>
      <header className="flex items-center gap-3">
        <Link
          href={backHref}
          aria-label="Volver a Recepción"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] text-[var(--rec-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 6-6 6 6 6" />
          </svg>
        </Link>
        <h1 className="rec-display min-w-0 flex-1 text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
          <span className="hidden sm:inline">Recepción · </span>Check-in
        </h1>
        {canOperate ? (
          <button
            type="submit"
            form="checkin-form"
            className="hidden h-14 items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] px-8 text-base font-bold whitespace-nowrap text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2 sm:inline-flex"
          >
            Hacer check-in
          </button>
        ) : null}
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}
      {pin ? (
        <PinCard
          pin={pin}
          hotelName={hotel.hotelName}
          roomsLine={`Habitación ${roomLabel} · ${booking.code}`}
          closeHref={backHref}
        />
      ) : null}

      <div className="flex items-center gap-3">
        <RoomNumber label={roomLabel} />
        <div className="min-w-0">
          <p className="rec-display text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
            {guestName}
          </p>
          <p className="text-[13px] text-[var(--rec-muted,#5C6663)]">
            {formatStayRange(booking.check_in, booking.check_out)} · {booking.adults + booking.children}{" "}
            {people === 1 ? "persona" : "personas"} · {booking.code}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section aria-label="Personas" className={cardClass}>
            <CheckinPeople
              hotelId={hotelId}
              bookingId={booking.id}
              bookingCode={booking.code}
              canOperate={canOperate}
              expectedCount={people}
              titularName={booking.guests?.full_name ?? ""}
              initialGuests={booking.booking_guests}
              hotelName={hotel.hotelName}
              roomsLine={`Habitación ${roomLabel} · ${booking.code}`}
            />
          </section>

          <section aria-label="Pago" className={cardClass}>
            <h2 className={sectionTitleClass}>Pago</h2>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="text-sm text-[var(--rec-ink,#1C2624)]">
                Total {pesos(booking.total_cents)} · pagado {pesos(summary.paymentsCents)}
              </p>
              <p
                className={`rec-display text-xl font-extrabold ${
                  summary.balanceCents > 0
                    ? "text-[var(--rec-debt,#9A3B12)]"
                    : summary.balanceCents < 0
                      ? "text-[var(--rec-block-ink,#8A2414)]"
                      : "text-[var(--rec-ink,#1C2624)]"
                }`}
              >
                {summary.balanceCents > 0
                  ? `Debe ${pesos(summary.balanceCents)}`
                  : summary.balanceCents < 0
                    ? `Cobrado de más ${pesos(-summary.balanceCents)}`
                    : "Pagado"}
              </p>
            </div>
            {canOperate ? (
              <CheckInForm
                formId="checkin-form"
                hideSubmit
                returnTo={`checkin:${booking.id}`}
                bookingId={booking.id}
                bookingCode={booking.code}
                hotelId={hotelId}
                canPay={canPay}
                tab={backTab}
                suggestedDepositCents={suggestedCheckinDepositCents(
                  booking.total_cents,
                  depositPercent,
                )}
                depositPercent={depositPercent}
                methods={METHODS}
              />
            ) : (
              <p className="mt-2 text-sm text-[var(--rec-muted,#5C6663)]">
                Tu reserva está confirmada. La seña se registra al hacer el check-in.
              </p>
            )}
          </section>
        </div>

        <section aria-label="Portal del huésped" className={cardClass}>
          <h2 className={sectionTitleClass}>Portal del huésped</h2>
          {stayQr && stayPath ? (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <details>
                <summary
                  className="cursor-pointer list-none [&::-webkit-details-marker]:hidden"
                  aria-label="Ampliar QR de Mi Estadía"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stayQr} alt={`QR Mi Estadía ${booking.code}`} width={112} height={112} />
                </summary>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={stayQr}
                  alt={`QR Mi Estadía ${booking.code} ampliado`}
                  width={280}
                  height={280}
                  className="mt-2 rounded-lg border border-stone-200"
                />
              </details>
              <p className="max-w-xs text-sm text-[var(--rec-muted,#5C6663)]">
                Que lo escanee con su celular para ver «Mi estadía». Tocá el QR para agrandarlo.
              </p>
            </div>
          ) : null}
          {stayPath && canOperate ? (
            <form action={whatsappStayPin} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="kind" value="stay" />
              <input type="hidden" name="returnTo" value={`checkin:${booking.id}`} />
              <label className="min-w-0 flex-1 text-xs text-stone-600">
                WhatsApp del huésped
                <input
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="Celular para enviar el enlace"
                  defaultValue={booking.guests?.phone ?? ""}
                  className="mt-1 block min-h-[var(--rec-control-h,44px)] w-full rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-white px-3 text-sm outline-none focus:border-[var(--rec-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
                />
              </label>
              <Button type="submit" variant="accentOutline" size="touch">
                Enviar
              </Button>
            </form>
          ) : null}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {checkinPath ? (
              <Link
                href={checkinPath}
                target="_blank"
                rel="noopener noreferrer"
                className={`${buttonClass("accentOutline", "touch")} w-full`}
              >
                Completar datos
              </Link>
            ) : null}
            {checkinPath ? <CopyCheckinLink path={checkinPath} /> : null}
            {stayPath ? (
              <CopyCheckinLink path={stayPath} label="Copiar Mi estadía" />
            ) : null}
            {stayPath ? (
              <Link
                href={stayPath}
                target="_blank"
                rel="noopener noreferrer"
                className={`${buttonClass("accentOutline", "touch")} w-full`}
              >
                Ver como huésped
              </Link>
            ) : null}
          </div>
        </section>
      </div>

      {canOperate ? (
        <ActionBar className="sm:hidden">
          <button
            type="submit"
            form="checkin-form"
            className="flex min-h-[var(--rec-primary-h,56px)] w-full items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2"
          >
            Hacer check-in
          </button>
        </ActionBar>
      ) : null}
    </div>
  );
}
