import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";
import { accountSummary } from "@/lib/booking-account";
import { currentLines } from "@/lib/booking-lines";
import { formatStayRange } from "@/lib/date-format";
import { titleCaseName } from "@/lib/format";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { daysBetweenDates } from "@/lib/reception-lists";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/website";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { ActionBar } from "@/components/ui/action-bar";
import { RoomNumber } from "@/components/ui/room-number";
import { CheckoutForm } from "@/components/checkout-form";

import { checkOut } from "../../actions";
import { CheckoutRegisterPayment } from "../../checkout-register-payment";
import { bricolage, inter } from "../../fonts";
import "../../../reception/reception-tokens.css";

const SELECT =
  "id, guest_id, code, check_in, check_out, status, total_cents, adults, children, guests(full_name), booking_rooms(id, room_id, check_in, check_out, status, rooms(code)), payments(amount_cents), booking_charges(amount_cents, voided_at)";

type Booking = {
  id: string;
  code: string;
  check_in: string;
  check_out: string;
  status: string;
  total_cents: number;
  adults: number;
  children: number;
  guests: { full_name: string } | null;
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
};

const cardClass =
  "rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] p-4 shadow-sm";
const sectionTitleClass =
  "text-xs font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase";
const lineClass =
  "flex items-baseline justify-between gap-3 border-b border-[var(--rec-line,#E4E4DF)] py-2 text-sm text-[var(--rec-ink,#1C2624)] last:border-b-0";

const primaryBtnClass =
  "items-center justify-center rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] font-bold whitespace-nowrap text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2";

/**
 * Pantalla propia de check-out (etapa 3): cuenta agregada de la estadía,
 * registro de pago con confirmación y cierre con motivo/comprobante, con
 * las acciones actuales sin cambios de reglas. Solo para reservas
 * `checked_in`; el éxito del cierre vuelve a la lista y los errores o el
 * registro de pago se quedan en esta pantalla.
 */
export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string; bookingId: string }>;
  searchParams: Promise<{
    pin?: string;
    ok?: string;
    error?: string;
    tab?: string;
  }>;
}) {
  const { hotelId, bookingId } = await params;
  const { pin, ok, error, tab } = await searchParams;
  const hotel = await requirePermission(hotelId, "reception", "view");
  const canOperate = can(hotel.permissions, "reception", "operate");
  const canPay = can(hotel.permissions, "payments", "create");
  const canViewCuenta = can(hotel.permissions, "bookings", "view");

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
  const nights = daysBetweenDates(booking.check_in, booking.check_out);
  const people = booking.adults + booking.children;
  const backTab =
    tab === "llegadas" || tab === "pronto" || tab === "en-casa" ? tab : "salidas";
  const backHref = `/dashboard/${hotelId}/reception?tab=${backTab}&code=${encodeURIComponent(booking.code)}`;

  if (booking.status !== "checked_in") {
    // Al cerrar (o si la reserva ya no está en casa) los avisos no se
    // pierden en el rebote a la lista.
    const backQuery = new URLSearchParams({ tab: backTab, code: booking.code });
    if (ok) backQuery.set("ok", ok);
    if (error) backQuery.set("error", error);
    if (pin) backQuery.set("pin", pin);
    redirect(`/dashboard/${hotelId}/reception?${backQuery.toString()}`);
  }

  const summary = accountSummary(booking);
  const scopeClass = `${inter.variable} ${bricolage.variable} reception-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`;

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
          <span className="hidden sm:inline">Recepción · </span>Check-out
        </h1>
        {canOperate ? (
          <button
            type="submit"
            form="checkout-form"
            className={`${primaryBtnClass} hidden h-14 px-8 text-base sm:inline-flex`}
          >
            Hacer check-out
          </button>
        ) : null}
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {ok ? <Alert tone="ok">{ok}</Alert> : null}

      <div className="flex items-center gap-3">
        <RoomNumber label={roomLabel} />
        <div className="min-w-0">
          <p className="rec-display text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
            {guestName}
          </p>
          <p className="text-[13px] text-[var(--rec-muted,#5C6663)]">
            {formatStayRange(booking.check_in, booking.check_out)} · {people}{" "}
            {people === 1 ? "persona" : "personas"} · {booking.code}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <section aria-label="Cuenta" className={cardClass}>
          <h2 className={sectionTitleClass}>Cuenta</h2>
          <div className="mt-1">
            <p className={lineClass}>
              <span>
                Alojamiento · {nights} {nights === 1 ? "noche" : "noches"}
              </span>
              <span className="font-medium">{pesos(summary.accommodationCents)}</span>
            </p>
            <p className={lineClass}>
              <span>Consumos</span>
              <span className="font-medium">{pesos(summary.chargesCents)}</span>
            </p>
            <p className={lineClass}>
              <span>Pagado</span>
              <span className="font-medium">− {pesos(summary.paymentsCents)}</span>
            </p>
          </div>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-semibold text-[var(--rec-ink,#1C2624)]">Saldo</p>
            <p
              className={`rec-display text-2xl font-extrabold sm:text-3xl ${
                summary.balanceCents > 0
                  ? "text-[var(--rec-debt,#9A3B12)]"
                  : summary.balanceCents < 0
                    ? "text-[var(--rec-block-ink,#8A2414)]"
                    : "text-[var(--rec-ink,#1C2624)]"
              }`}
            >
              {summary.balanceCents > 0
                ? pesos(summary.balanceCents)
                : summary.balanceCents < 0
                  ? `Cobrado de más ${pesos(-summary.balanceCents)}`
                  : "Pagado"}
            </p>
          </div>
          {canViewCuenta ? (
            <Link
              href={`/dashboard/${hotelId}/bookings/cuenta/${booking.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${buttonClass("accentOutline", "touch")} mt-3 w-full`}
            >
              Ver cuenta completa
            </Link>
          ) : null}
        </section>

        <div className="space-y-4">
          <section aria-label="Registrar pago" className={cardClass}>
            <h2 className={sectionTitleClass}>Registrar pago</h2>
            <div className="mt-3">
              {canPay && summary.balanceCents > 0 ? (
                <CheckoutRegisterPayment
                  hotelId={hotelId}
                  bookingId={booking.id}
                  bookingCode={booking.code}
                  balanceCents={summary.balanceCents}
                />
              ) : (
                <p className="text-sm text-[var(--rec-muted,#5C6663)]">
                  {summary.balanceCents <= 0
                    ? "Sin saldo pendiente: no hay pagos para registrar."
                    : "No tenés permiso para registrar pagos."}
                </p>
              )}
            </div>
          </section>

          <section aria-label="Cierre" className={cardClass}>
            <h2 className={sectionTitleClass}>Cierre</h2>
            <div className="mt-3">
              {canOperate ? (
                <CheckoutForm
                  stacked
                  formId="checkout-form"
                  hideSubmit
                  returnTo={`checkout:${booking.id}`}
                  tab={backTab}
                  action={checkOut}
                  hotelId={hotelId}
                  bookingId={booking.id}
                  bookingCode={booking.code}
                  balanceCents={summary.balanceCents}
                />
              ) : (
                <p className="text-sm text-[var(--rec-muted,#5C6663)]">
                  Solo quien opera Recepción puede cerrar la estadía.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>

      {canOperate ? (
        <ActionBar className="sm:hidden">
          <button
            type="submit"
            form="checkout-form"
            className={`${primaryBtnClass} flex min-h-[var(--rec-primary-h,56px)] w-full text-base`}
          >
            Hacer check-out
          </button>
        </ActionBar>
      ) : null}
    </div>
  );
}
