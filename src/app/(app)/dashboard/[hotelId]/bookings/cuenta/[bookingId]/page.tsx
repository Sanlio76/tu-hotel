import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { qrDataURL } from "@/lib/qr";
import { formatGuestPinRenewalBadge } from "@/lib/guest-pin-renewal";

import { requirePermission } from "@/lib/auth/session";
import { accountSummary } from "@/lib/booking-account";
import { formatDateEsAr, formatStayRange } from "@/lib/date-format";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { paymentTypeLabel } from "@/lib/payment-types";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { pesos } from "@/lib/reports";
import { PrintButton } from "@/components/ui/print-button";
import { buttonClass } from "@/components/ui/button";

import { bricolage, inter } from "../../../reception/fonts";
import { CopyCheckinLink } from "../../../reception/copy-checkin-link";
import "../../bookings-tokens.css";
import { addBookingCharge, voidBookingCharge } from "../../../reception/actions";
import { ChargeRequestFields } from "@/components/charge-request-fields";
import { chargeRequestLabel } from "@/lib/charge-request";
import { addPostCheckoutCharge, changeBookingGuests } from "./account-actions";
import { emailPass, setPayAtHotel, whatsappPass } from "./pass-actions";
import { RegisterPaymentForm } from "./register-payment-form";
import { VoidPaymentControl } from "./void-payment-control";

type PassStatus = {
  ready: boolean;
  reason: "pending_confirmation" | "payment_missing" | "closed" | "finished" | null;
  paid_cents: number;
  deposit_cents: number | null;
  pay_at_hotel: boolean;
  hotel_pay_at_hotel: boolean;
};

function passText(pass: PassStatus): string {
  if (pass.ready) {
    if (pass.pay_at_hotel) return "Habilitado: la reserva está marcada «paga en el hotel».";
    if (pass.hotel_pay_at_hotel && pass.paid_cents === 0) return "Habilitado: el hotel permite pagar al llegar.";
    return "Habilitado: confirmada y con la seña acreditada.";
  }
  switch (pass.reason) {
    case "pending_confirmation":
      return "Sin QR: la reserva todavía no está confirmada.";
    case "payment_missing":
      return pass.deposit_cents
        ? `Sin QR: falta acreditar la seña de ${pesos(pass.deposit_cents)} (pagado ${pesos(pass.paid_cents)}).`
        : "Sin QR: falta registrar un pago (o marcar «paga en el hotel»).";
    case "closed":
      return "Sin pase: la reserva está cancelada, vencida o no se presentó.";
    case "finished":
      return "La estadía ya terminó.";
    default:
      return "Sin pase.";
  }
}

const STATUS_BADGE_LABEL: Record<string, string> = {
  pending: "Pendiente",
  confirmed: "Confirmada",
  checked_in: "En hotel",
  checked_out: "Finalizada",
  cancelled: "Cancelada",
  expired: "Vencida",
  no_show: "No show",
};

const METHOD_LABEL: Record<string, string> = {
  cash: "Efectivo",
  debit: "Débito",
  credit: "Crédito",
  transfer: "Transferencia",
  qr: "QR",
  other: "Otro",
};

/** Detalle de cuenta imprimible (comprobante no fiscal) para entregar al huésped. */
export default async function BookingAccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string; bookingId: string }>;
  searchParams: Promise<{
    ok?: string;
    error?: string;
    personas?: string;
    edades?: string;
    antes?: string;
    nuevo?: string;
  }>;
}) {
  const { hotelId, bookingId } = await params;
  const { ok, error, personas, edades, antes, nuevo } = await searchParams;

  const hotel = await requirePermission(hotelId, "bookings", "view");

  const supabase = await createClient();
  const { data: booking } = await supabase
    .from("bookings")
    .select(
      "id, code, check_in, check_out, status, total_cents, invoice_number, adults, children, children_ages, checkin_token, pay_at_hotel, pay_at_hotel_reason, guest_pin_renewals_count, guest_pin_last_renewed_at, guests(full_name, email, phone), booking_rooms(room_id, rooms(code)), payments(id, amount_cents, created_at, method, type, note, reverses_payment_id), booking_charges(id, description, amount_cents, source, pos_sale_id, voided_at, created_at, post_checkout, maintenance_ticket_id, charge_reason, requested_by, request_channel, one_time_code_id)",
    )
    .eq("id", bookingId)
    .eq("hotel_id", hotelId)
    .maybeSingle();

  if (!booking) notFound();

  type Row = {
    id: string;
    code: string;
    check_in: string;
    check_out: string;
    status: string;
    total_cents: number;
    invoice_number: string | null;
    adults: number;
    children: number;
    children_ages: number[] | null;
    checkin_token: string | null;
    guest_pin_renewals_count: number;
    guest_pin_last_renewed_at: string | null;
    pay_at_hotel: boolean;
    pay_at_hotel_reason: string | null;
    payments: Array<{
      id: string;
      amount_cents: number;
      created_at: string;
      method: string;
      type: string;
      note: string | null;
      reverses_payment_id: string | null;
    }>;
    booking_charges: Array<{
      id: string;
      description: string;
      amount_cents: number;
      source: string;
      pos_sale_id: string | null;
      voided_at: string | null;
      created_at: string;
      post_checkout: boolean;
      maintenance_ticket_id: string | null;
      charge_reason: string | null;
      requested_by: string | null;
      request_channel: string | null;
      one_time_code_id: string | null;
    }>;
    guests:
      | { full_name: string; email: string | null; phone: string | null }
      | { full_name: string; email: string | null; phone: string | null }[]
      | null;
    booking_rooms: Array<{ room_id: string; rooms: { code: string } | null }>;
  };
  const row = booking as unknown as Row;
  const guest = Array.isArray(row.guests) ? row.guests[0] : row.guests;
  const summary = accountSummary(row);
  const roomsLabel = row.booking_rooms
    .map((l) => l.rooms?.code ?? "?")
    .join(", ");
  const checkinPath = row.checkin_token
    ? `/h/${hotel.hotelSlug}/checkin/${row.checkin_token}`
    : null;
  const stayPath = row.checkin_token
    ? `/h/${hotel.hotelSlug}/mi-estadia/${row.checkin_token}`
    : null;
  const hostHeader = (await headers()).get("host") ?? "";
  const stayQr =
    stayPath && hostHeader ? await qrDataURL(`https://${hostHeader}${stayPath}`) : null;
  const { data: passData } = await supabase.rpc("booking_pass_status", { p_booking_id: row.id });
  const pass = passData as PassStatus | null;
  const canAuthorize = can(hotel.permissions, "bookings", "authorize");
  const canPay = can(hotel.permissions, "payments", "create");
  const canVoid = can(hotel.permissions, "payments", "authorize");
  const open = ["pending", "confirmed", "checked_in"].includes(row.status);
  // Pago original anulado: hay una fila reversal que lo apunta.
  const reversalNoteById = new Map<string, string | null>();
  for (const p of row.payments) {
    if (p.reverses_payment_id) reversalNoteById.set(p.reverses_payment_id, p.note);
  }
  const paymentAmountText = (cents: number) =>
    cents < 0 ? `+${pesos(-cents)}` : `−${pesos(cents)}`;
  // Personas (Paquete 23): se cambian mientras la reserva no empezó.
  const canChangeGuests =
    ["pending", "confirmed"].includes(row.status) && can(hotel.permissions, "bookings", "edit");
  const agesText = (row.children_ages ?? []).join(", ");
  const confirmingGuests = canChangeGuests && personas !== undefined && nuevo !== undefined;

  // Cargo posterior al check-out (D-190): encargado, con incidencia de una habitación de la reserva.
  const canPostCheckout = row.status === "checked_out" && can(hotel.permissions, "charges", "authorize");
  const roomIds = [...new Set(row.booking_rooms.map((l) => l.room_id))];
  const { data: ticketRows } = canPostCheckout && roomIds.length
    ? await supabase
        .from("maintenance_tickets")
        .select("id, description, status, created_at, rooms(code)")
        .eq("hotel_id", hotelId)
        .in("room_id", roomIds)
        .order("created_at", { ascending: false })
        .limit(20)
    : { data: [] };
  const tickets = (ticketRows ?? []) as unknown as Array<{
    id: string;
    description: string;
    status: string;
    created_at: string;
    rooms: { code: string } | null;
  }>;
  const { data: settingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .maybeSingle();
  const postCheckoutDays =
    Number((settingsRow?.settings as { post_checkout_charge_days?: number } | null)?.post_checkout_charge_days ?? 7);
  const canAddCharge = can(hotel.permissions, "charges", "add");
  const canVoidCharge = can(hotel.permissions, "charges", "void");
  const chargeRequiresAdult =
    ((settingsRow?.settings ?? {}) as { pos_charge_requires_adult?: boolean | null })
      .pos_charge_requires_adult ?? false;
  const chargeRequiresPin =
    ((settingsRow?.settings ?? {}) as { pos_charge_requires_pin?: boolean | null })
      .pos_charge_requires_pin ?? false;
  const guestPinRenewalBadge =
    row.status === "checked_in"
      ? formatGuestPinRenewalBadge(
          row.guest_pin_renewals_count,
          row.guest_pin_last_renewed_at,
          hotel.timezone ?? "America/Argentina/Buenos_Aires",
        )
      : null;
  const oneTimeCodesEnabled =
    ((settingsRow?.settings ?? {}) as { one_time_charge_codes_enabled?: boolean | null })
      .one_time_charge_codes_enabled ?? false;

  const scopeClass = `${inter.variable} ${bricolage.variable} bookings-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-10 sm:-mx-6 sm:px-6`;
  const cardClass =
    "rounded-[var(--res-radius-card,18px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] p-4 shadow-sm sm:p-5";

  return (
    <div className={scopeClass}>
      <header className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div className="flex min-w-0 items-start gap-3">
          <Link
            href={`/dashboard/${hotelId}/bookings#booking-${row.code}`}
            aria-label="Volver a la reserva"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] text-[var(--res-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 6-6 6 6 6" />
            </svg>
          </Link>
          <div className="min-w-0">
            <h1 className="res-display truncate text-2xl font-extrabold text-[var(--res-ink,#1C2624)] sm:text-3xl">
              {guest?.full_name ?? "—"}
            </h1>
            <p className="mt-0.5 text-[13px] text-[var(--res-muted,#5C6663)]">
              {row.code} · Hab. {roomsLabel} · {formatStayRange(row.check_in, row.check_out)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[var(--res-accent-soft,#E7EFED)] px-3 py-1 text-xs font-bold text-[var(--res-accent,#134E48)]">
            {STATUS_BADGE_LABEL[row.status] ?? row.status}
          </span>
          <Link
            href={`/dashboard/${hotelId}/bookings#booking-${row.code}`}
            className={`${buttonClass("accentOutline", "touch")} hidden sm:inline-flex`}
          >
            Volver a Reservas
          </Link>
        </div>
      </header>

      {ok && <Alert tone="ok">{ok}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      <section
        aria-label="Saldo pendiente"
        className="rounded-[var(--res-radius-card,18px)] bg-[var(--res-accent,#134E48)] p-5 text-white shadow-sm print:hidden"
      >
        <p className="text-xs font-bold tracking-wider uppercase opacity-80">Saldo pendiente</p>
        <p className="res-display mt-1 text-4xl font-extrabold tabular-nums" data-testid="pending-balance">
          {pesos(summary.balanceCents)}
        </p>
        <p className="mt-1 text-sm tabular-nums opacity-85">
          Total {pesos(row.total_cents + summary.chargesCents)} · Pagado {pesos(summary.paymentsCents)}
        </p>
        {guestPinRenewalBadge && (
          <p className="mt-2">
            <span
              data-testid="guest-pin-renewal-badge"
              className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-1 text-[11px] leading-none font-semibold text-white ring-1 ring-white/25"
            >
              {guestPinRenewalBadge}
            </span>
          </p>
        )}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">

      <section
        id="personas"
        aria-labelledby="personas-titulo"
        className={`${cardClass} space-y-3 print:hidden lg:col-start-2 lg:row-start-1`}
      >
        <h2 id="personas-titulo" className="res-display text-lg font-extrabold text-[var(--res-ink,#1C2624)]">
          Personas
        </h2>
        <p className="text-sm text-stone-600">
          {row.adults} {row.adults === 1 ? "adulto" : "adultos"}
          {row.children > 0 &&
            ` · ${row.children} ${row.children === 1 ? "menor" : "menores"}${agesText ? ` (${agesText} años)` : ""}`}
        </p>
        {confirmingGuests ? (
          <form action={changeBookingGuests} className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="bookingId" value={row.id} />
            <input type="hidden" name="adults" value={personas} />
            <input type="hidden" name="childAges" value={edades ?? ""} />
            <input type="hidden" name="confirm" value="1" />
            <p role="alert" className="text-sm text-amber-900">
              Con {personas} {personas === "1" ? "adulto" : "adultos"}
              {edades ? ` y menores de ${edades.split(",").join(", ")} años` : ""} el total pasa de{" "}
              <strong>{pesos(Number(antes ?? row.total_cents))}</strong> a <strong>{pesos(Number(nuevo))}</strong>. Lo
              ya pagado no cambia.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={buttonClass("primary", "lg")}>
                Confirmar el cambio
              </button>
              <Link
                href={`/dashboard/${hotelId}/bookings/cuenta/${row.id}`}
                className={buttonClass("ghost", "lg")}
              >
                Cancelar
              </Link>
            </div>
          </form>
        ) : (
          canChangeGuests && (
            <form action={changeBookingGuests} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={row.id} />
              <label className="text-xs text-stone-600">
                Adultos
                <input
                  name="adults"
                  type="number"
                  min="1"
                  max="20"
                  defaultValue={row.adults}
                  className="mt-1 block w-20 rounded-lg border border-stone-300 px-3 py-2 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </label>
              <label className="text-xs text-stone-600">
                Edad de cada menor (separadas por coma)
                <input
                  name="childAges"
                  inputMode="numeric"
                  placeholder="Ej.: 5, 14"
                  defaultValue={agesText}
                  className="mt-1 block w-48 rounded-lg border border-stone-300 px-3 py-2 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </label>
              <button type="submit" className={buttonClass("secondary", "lg")}>
                Cambiar personas
              </button>
            </form>
          )
        )}
        {canChangeGuests && !confirmingGuests && (
          <p className="text-xs text-stone-500">
            Con una sola habitación el precio se recalcula y te mostramos el nuevo total antes de guardarlo.
          </p>
        )}
      </section>

      <section
        data-testid="payments-panel"
        className={`${cardClass} space-y-3 print:hidden lg:col-start-1 lg:row-start-1`}
      >
        <h2 className="res-display text-lg font-extrabold text-[var(--res-ink,#1C2624)]">Pagos</h2>
        <div className="text-sm">
          <p className="flex items-baseline justify-between gap-3 border-b border-[var(--res-line,#E4E4DF)] py-1.5">
            <span className="text-[var(--res-muted,#5C6663)]">Alojamiento</span>
            <span className="font-semibold tabular-nums">{pesos(row.total_cents)}</span>
          </p>
          <p className="flex items-baseline justify-between gap-3 border-b border-[var(--res-line,#E4E4DF)] py-1.5">
            <span className="text-[var(--res-muted,#5C6663)]">Pagos</span>
            <span className="font-semibold tabular-nums">−{pesos(summary.paymentsCents)}</span>
          </p>
          <p className="flex items-baseline justify-between gap-3 py-1.5">
            <span className="text-[var(--res-muted,#5C6663)]">Saldo</span>
            <span
              className={`font-bold tabular-nums ${
                summary.balanceCents > 0 ? "text-[var(--res-debt,#9A3B12)]" : "text-[var(--res-ink,#1C2624)]"
              }`}
            >
              {pesos(summary.balanceCents)}
            </span>
          </p>
        </div>
        {row.payments.length === 0 ? (
          <p className="text-sm text-stone-600">Todavía no hay pagos registrados.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {row.payments.map((p) => {
              const isReversal = p.reverses_payment_id !== null;
              const isVoided = !isReversal && reversalNoteById.has(p.id);
              const label = paymentTypeLabel(p.type);
              return (
                <li key={p.id} className="flex items-center justify-between gap-3">
                  <span className={isVoided ? "text-stone-400 line-through" : ""}>
                    {formatDateEsAr(hotelToday(hotel.timezone, new Date(p.created_at)))} · {label}
                    {!isReversal && ` (${METHOD_LABEL[p.method] ?? p.method})`}
                    {isVoided && (
                      <span className="ml-2 text-xs text-stone-500">
                        Anulado{reversalNoteById.get(p.id) ? `: ${reversalNoteById.get(p.id)}` : ""}
                      </span>
                    )}
                    {isReversal && p.note && (
                      <span className="block text-xs text-stone-500">Motivo: {p.note}</span>
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    <span
                      className={`font-mono tabular-nums ${isVoided ? "text-stone-400 line-through" : ""}`}
                    >
                      {paymentAmountText(p.amount_cents)}
                    </span>
                    {!isReversal && !isVoided && canVoid && (
                      <VoidPaymentControl
                        hotelId={hotelId}
                        bookingId={row.id}
                        paymentId={p.id}
                        amountCents={p.amount_cents}
                        method={p.method}
                        createdAt={hotelToday(hotel.timezone, new Date(p.created_at))}
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {canPay && summary.balanceCents > 0 && (
          <RegisterPaymentForm
            hotelId={hotelId}
            bookingId={row.id}
            balanceCents={summary.balanceCents}
          />
        )}
      </section>

      {pass && checkinPath && (
        <section
          data-testid="pass-panel"
          className={`${cardClass} space-y-3 print:hidden lg:col-start-2 lg:row-start-2`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="res-display text-lg font-extrabold text-[var(--res-ink,#1C2624)]">
              Pase y Mi estadía
            </h2>
            <span
              data-testid="pass-status"
              className={`rounded-full px-3 py-1 text-xs font-bold text-white ${
                pass.ready ? "bg-[var(--res-accent,#134E48)]" : "bg-amber-700"
              }`}
            >
              {pass.ready ? "QR habilitado" : "QR no habilitado"}
            </span>
          </div>
          <p className="text-sm text-[var(--res-muted,#5C6663)]">{passText(pass)}</p>

          {stayQr && stayPath && (
            <div className="flex flex-wrap items-center gap-4">
              <details>
                <summary
                  className="cursor-pointer list-none outline-none [&::-webkit-details-marker]:hidden"
                  aria-label="Ampliar QR de Mi Estadía"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stayQr} alt={`QR Mi Estadía ${row.code}`} width={112} height={112} />
                </summary>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={stayQr}
                  alt={`QR Mi Estadía ${row.code} ampliado`}
                  width={280}
                  height={280}
                  className="mt-2 rounded-lg border border-[var(--res-line,#E4E4DF)]"
                />
              </details>
              <div className="flex min-w-0 flex-col items-start gap-2">
                <CopyCheckinLink path={stayPath} label="Copiar enlace de Mi estadía" />
                <Link
                  href={stayPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-[var(--res-accent,#134E48)] underline-offset-2 hover:underline"
                >
                  Ver como huésped
                </Link>
                <p className="text-xs break-all text-[var(--res-muted,#5C6663)]">
                  {`https://${hostHeader}${stayPath}`}
                </p>
              </div>
            </div>
          )}
          {checkinPath && (
            <div className="flex flex-wrap items-center gap-2">
              <CopyCheckinLink path={checkinPath} />
              <Link
                href={checkinPath}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-[var(--res-accent,#134E48)] underline-offset-2 hover:underline"
              >
                Completar datos
              </Link>
            </div>
          )}

          {open && (
            <div className="flex flex-wrap gap-2">
              <form action={emailPass} className="flex-1">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="bookingId" value={row.id} />
                <button
                  type="submit"
                  disabled={!guest?.email}
                  title={guest?.email ? undefined : "El huésped no tiene email cargado"}
                  className={`${buttonClass("accentOutline", "touch")} w-full`}
                >
                  Enviar enlace por email
                </button>
              </form>
              <form action={whatsappPass} className="flex-1">
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="bookingId" value={row.id} />
                <button
                  type="submit"
                  disabled={!guest?.phone}
                  title={guest?.phone ? undefined : "El huésped no tiene teléfono cargado"}
                  className={`${buttonClass("accentOutline", "touch")} w-full`}
                >
                  Enviar por WhatsApp
                </button>
              </form>
            </div>
          )}
        </section>
      )}

      {open && canAuthorize && (
        <details
          className={`${cardClass} group print:hidden lg:col-start-1 lg:row-start-4`}
        >
          <summary className="flex cursor-pointer list-none items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-[var(--res-ink,#1C2624)]">Pago en el hotel</span>
              <span className="block text-sm text-[var(--res-muted,#5C6663)]">
                Permitir o no, con motivo
              </span>
            </span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--res-accent,#134E48)] transition-transform group-open:rotate-90">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </summary>
          <form action={setPayAtHotel} className="mt-3 grid gap-2 text-sm">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="bookingId" value={row.id} />
            <input type="hidden" name="enabled" value={row.pay_at_hotel ? "false" : "true"} />
            <label className="grid gap-1">
              <span className="font-medium text-stone-700">
                {row.pay_at_hotel
                  ? `Marcada «paga en el hotel»${row.pay_at_hotel_reason ? ` (${row.pay_at_hotel_reason})` : ""}`
                  : "Excepción «paga en el hotel»: habilita el QR sin seña"}
              </span>
              <input
                name="reason"
                required
                minLength={3}
                maxLength={200}
                placeholder="Motivo (queda en la auditoría)"
                className="min-h-[var(--res-control-h,44px)] rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 py-2 text-[var(--res-ink,#1C2624)] transition-colors outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
            <button
              type="submit"
              className={`${buttonClass("primary", "touch")} justify-self-start`}
            >
              {row.pay_at_hotel ? "Quitar «paga en el hotel»" : "Marcar «paga en el hotel»"}
            </button>
          </form>
        </details>
      )}

      {canPostCheckout && (
        <details
          data-testid="post-checkout-charge"
          className={`${cardClass} group border-amber-200 bg-amber-50 print:hidden lg:col-start-1 lg:row-start-3`}
        >
          <summary className="flex cursor-pointer list-none items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-[var(--res-ink,#1C2624)]">Cargo posterior</span>
              <span className="block text-sm text-[var(--res-muted,#5C6663)]">
                Desde Mantenimiento
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-stone-200/70 px-2.5 py-1 text-[11px] font-semibold text-stone-600">
              Solo finalizadas
            </span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--res-accent,#134E48)] transition-transform group-open:rotate-90">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </summary>
          <div className="mt-3 space-y-3">
          <p className="text-xs text-stone-600">
            Para un daño descubierto después de la salida, hasta {postCheckoutDays}{" "}
            {postCheckoutDays === 1 ? "día" : "días"} después del check-out. Necesita la incidencia de la
            habitación y un motivo; se avisa al huésped si tiene email.
          </p>
          {tickets.length === 0 ? (
            <p className="text-sm text-stone-700">
              No hay incidencias de las habitaciones de esta reserva. Cargala primero en Mantenimiento.
            </p>
          ) : (
            <form action={addPostCheckoutCharge} className="grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={row.id} />
              <label className="text-xs text-stone-600 sm:col-span-2">
                Incidencia
                <select
                  name="ticketId"
                  required
                  defaultValue=""
                  className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm"
                >
                  <option value="" disabled>
                    Elegí…
                  </option>
                  {tickets.map((t) => (
                    <option key={t.id} value={t.id}>
                      Hab. {t.rooms?.code ?? "?"} · {formatDateEsAr(hotelToday(hotel.timezone, new Date(t.created_at)))} ·{" "}
                      {t.description.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-stone-600">
                Concepto
                <input
                  name="description"
                  required
                  maxLength={200}
                  placeholder="Ej. lámpara rota"
                  className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-stone-600">
                Importe ($)
                <input
                  name="amountPesos"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-stone-600 sm:col-span-2">
                Motivo
                <input
                  name="reason"
                  required
                  minLength={3}
                  maxLength={300}
                  placeholder="Ej. Limpieza la encontró rota al entrar"
                  className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm"
                />
              </label>
              <button
                type="submit"
                className={`${buttonClass("primary", "sm")} justify-self-start`}
              >
                Cargar a la cuenta finalizada
              </button>
            </form>
          )}
          </div>
        </details>
      )}


      {canAddCharge && row.status === "checked_in" && (
        <details
          className={`${cardClass} group print:hidden lg:col-start-1 lg:row-start-2`}
        >
          <summary className="flex cursor-pointer list-none items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-[var(--res-ink,#1C2624)]">Cargar consumo</span>
              <span className="block text-sm text-[var(--res-muted,#5C6663)]">
                Con código de cargo
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-stone-200/70 px-2.5 py-1 text-[11px] font-semibold text-stone-600">
              Solo en hotel
            </span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[var(--res-accent,#134E48)] transition-transform group-open:rotate-90">
              <path d="m9 6 6 6-6 6" />
            </svg>
          </summary>
          <form action={addBookingCharge} className="mt-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="bookingId" value={row.id} />
            <input type="hidden" name="bookingCode" value={row.code} />
            <input type="hidden" name="tab" value="en-casa" />
            <label className="min-w-44 flex-1 text-xs text-stone-600">
              Nuevo consumo: concepto
              <input
                name="description"
                required
                placeholder="Ej. lavandería"
                className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
            <label className="text-xs text-stone-600">
              Importe ($)
              <input
                name="amountPesos"
                type="number"
                min="0.01"
                step="0.01"
                required
                className="mt-1 w-24 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
            <ChargeRequestFields />
            {chargeRequiresAdult && (
              <label className="flex items-start gap-2 text-xs text-stone-600">
                <input
                  type="checkbox"
                  name="adultConfirmed"
                  value="1"
                  required
                  className="mt-0.5 accent-stone-900"
                />
                <span>Un adulto responsable autorizó este consumo</span>
              </label>
            )}
            {(chargeRequiresPin || oneTimeCodesEnabled) && (
              <label className="text-xs text-stone-600">
                Código de cargo
                <input
                  name="chargePin"
                  required={chargeRequiresPin}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  placeholder={oneTimeCodesEnabled ? "PIN 6 o código 4 dígitos" : "6 dígitos"}
                  className="mt-1 w-40 rounded-lg border border-stone-300 px-2 py-1.5 text-sm tracking-widest transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
              </label>
            )}
            <button
              type="submit"
              className="flex min-h-[var(--res-control-h,44px)] items-center justify-center rounded-[var(--res-radius-btn,12px)] border border-[var(--res-accent,#134E48)] bg-white px-4 font-semibold text-[var(--res-accent,#134E48)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
            >
              Cargar consumo
            </button>
          </form>
        </details>
      )}

      <div
        className={`${cardClass} print:border-0 print:shadow-none lg:col-start-2 lg:row-start-3`}
      >
        <div className="mb-3 flex items-center justify-between gap-3 print:hidden">
          <h2 className="res-display text-lg font-extrabold text-[var(--res-ink,#1C2624)]">
            Detalle de cuenta
          </h2>
          <PrintButton label="Imprimir detalle de cuenta" />
        </div>
        <h1 className="text-center text-lg font-semibold">
          {hotel.hotelName}
        </h1>
        <p className="mt-1 text-center text-sm text-stone-600">
          Detalle de cuenta · Reserva {row.code}
        </p>
        <p className="text-center text-sm text-stone-600">
          {guest?.full_name ?? "—"} · Habitación {roomsLabel}
        </p>
        <p className="text-center text-sm text-stone-600">
          {formatStayRange(row.check_in, row.check_out)}
        </p>

        <div className="my-4 border-t border-dashed border-stone-300" />

        <ul className="space-y-1.5 text-sm">
          <li className="flex justify-between">
            <span>Alojamiento</span>
            <span className="font-mono tabular-nums">{pesos(row.total_cents)}</span>
          </li>
          {row.booking_charges.map((c) => (
            <li key={c.id} className="flex justify-between gap-3">
              <span className={c.voided_at ? "text-stone-400 line-through" : ""}>
                {formatDateEsAr(hotelToday(hotel.timezone, new Date(c.created_at)))} · {c.description}
                {chargeRequestLabel(c.requested_by, c.request_channel) && (
                  <span className="ml-2 text-xs text-stone-500">
                    ({chargeRequestLabel(c.requested_by, c.request_channel)})
                  </span>
                )}
                {c.one_time_code_id && (
                  <span className="ml-2 text-xs font-medium text-emerald-700">
                    Autorizado por {guest?.full_name ?? "el titular"}
                  </span>
                )}
                {c.post_checkout ? " (posterior al check-out)" : ""}
                {c.voided_at ? " (anulado)" : ""}
                {c.charge_reason && (
                  <span className="block text-xs text-stone-500">Motivo: {c.charge_reason}</span>
                )}
                {c.pos_sale_id && (
                  <Link
                    href={`/dashboard/${hotelId}/comercio/ticket/${c.pos_sale_id}`}
                    className="ml-2 text-xs text-brand-800 underline print:hidden"
                  >
                    Ver ticket
                  </Link>
                )}
              </span>
              <span className="flex items-center gap-2">
                <span
                  className={`font-mono tabular-nums ${c.voided_at ? "text-stone-400 line-through" : ""}`}
                >
                  {pesos(c.amount_cents)}
                </span>
                {canVoidCharge && !c.voided_at && c.source === "manual" && (
                  <form action={voidBookingCharge} className="flex items-center gap-1 print:hidden">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="chargeId" value={c.id} />
                    <input type="hidden" name="bookingCode" value={row.code} />
                    <input type="hidden" name="tab" value="en-casa" />
                    <input
                      name="voidReason"
                      required
                      placeholder="Motivo"
                      aria-label="Motivo de anulación"
                      className="w-28 rounded border border-stone-300 px-1.5 py-1 text-xs transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                    />
                    <button type="submit" className={buttonClass("danger", "sm")}>
                      Anular
                    </button>
                  </form>
                )}
              </span>
            </li>
          ))}
          {row.payments.map((p) => {
            const isReversal = p.reverses_payment_id !== null;
            const isVoided = !isReversal && reversalNoteById.has(p.id);
            const label = paymentTypeLabel(p.type);
            return (
              <li key={p.id} className="flex justify-between gap-3 text-stone-600">
                <span className={isVoided ? "text-stone-400 line-through" : ""}>
                  {formatDateEsAr(hotelToday(hotel.timezone, new Date(p.created_at)))} · {label}
                  {!isReversal && ` (${METHOD_LABEL[p.method] ?? p.method})`}
                  {isVoided ? " · Anulado" : ""}
                  {isReversal && p.note ? ` · Motivo: ${p.note}` : ""}
                </span>
                <span
                  className={`font-mono tabular-nums ${isVoided ? "text-stone-400 line-through" : ""}`}
                >
                  {paymentAmountText(p.amount_cents)}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="my-4 border-t border-dashed border-stone-300" />
        <p className="flex justify-between text-base font-bold">
          <span>Saldo</span>
          <span className="font-mono tabular-nums">{pesos(summary.balanceCents)}</span>
        </p>
        <p className="mt-1 text-xs text-stone-500">
          Este detalle no es una factura. Emití la factura correspondiente con
          el sistema de facturación del hotel.
        </p>
        {row.invoice_number && (
          <p className="mt-2 text-sm text-stone-600">
            N° de comprobante: {row.invoice_number}
          </p>
        )}

        <p className="mt-6 text-center text-xs text-stone-500">
          Comprobante no válido como factura
        </p>
      </div>
      </div>
    </div>
  );
}
