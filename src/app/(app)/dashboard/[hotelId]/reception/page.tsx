import { headers } from "next/headers";
import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { accountSummary } from "@/lib/booking-account";
import { receptionBookingPath } from "@/lib/checkin";
import { currentLines } from "@/lib/booking-lines";
import { hotelToday } from "@/lib/hotel-today";
import { titleCaseName } from "@/lib/format";
import { formatStayRange } from "@/lib/date-format";
import { can } from "@/lib/permissions";
import { suggestedCheckinDepositCents } from "@/lib/payment-registration";
import { qrDataURL } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/website";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { StatCard } from "@/components/ui/stat-card";

import { PrintButton } from "@/components/ui/print-button";
import { ChargeRequestFields } from "@/components/charge-request-fields";
import { chargeRequestLabel } from "@/lib/charge-request";

import {
  addBookingCharge,
  checkIn,
  checkOut,
  issueChargePin,
  markAllGuestsArrived,
  markGuestArrival,
  registerPayment,
  voidBookingCharge,
  whatsappStayPin,
} from "./actions";
import { AutoRefresh } from "./auto-refresh";
import { resolveShiftNote } from "../novedades/actions";
import { ScanSessionLauncher } from "./scan-session";
import { CopyCheckinLink } from "./copy-checkin-link";

const METHODS = [
  { value: "cash", label: "Efectivo" },
  { value: "debit", label: "Débito" },
  { value: "credit", label: "Crédito" },
  { value: "transfer", label: "Transferencia" },
  { value: "qr", label: "QR" },
  { value: "other", label: "Otro" },
];

type GuestRow = {
  id: string;
  position: number;
  full_name: string;
  document_type: string | null;
  document_number: string | null;
  arrived_at: string | null;
};

type BookingRow = {
  id: string;
  guest_id: string | null;
  code: string;
  check_in: string;
  check_out: string;
  status: string;
  total_cents: number;
  invoice_number: string | null;
  adults: number;
  children: number;
  checkin_token: string | null;
  charge_pin_locked_at: string | null;
  guests: { full_name: string } | null;
  booking_rooms: {
    id: string;
    room_id: string;
    check_in: string;
    check_out: string;
    status: string;
    rooms: { code: string } | null;
  }[];
  payments: { amount_cents: number }[];
  booking_charges: {
    id: string;
    description: string;
    amount_cents: number;
    source: string;
    pos_sale_id: string | null;
    voided_at: string | null;
    requested_by: string | null;
    request_channel: string | null;
    one_time_code_id: string | null;
  }[];
  booking_guests: GuestRow[];
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  confirmed: "Confirmada",
  checked_in: "En casa",
  checked_out: "Finalizada",
};

function balanceOf(booking: BookingRow): number {
  return accountSummary(booking).balanceCents;
}

function PaymentBadge({ balance }: { balance: number }) {
  if (balance === 0) return <Badge tone="success">Pagado</Badge>;
  if (balance > 0)
    return <Badge tone="warning">Pendiente {pesos(balance)}</Badge>;
  return (
    <Badge tone="danger" title="Revisar antes del check-out">
      Cobrado de más {pesos(-balance)}
    </Badge>
  );
}

function GuestList({
  booking,
  hotelId,
  hotelSlug,
  canOperate,
  tab,
}: {
  booking: BookingRow;
  hotelId: string;
  hotelSlug: string;
  canOperate: boolean;
  tab?: string;
}) {
  const guests = [...(booking.booking_guests ?? [])].sort(
    (a, b) => a.position - b.position,
  );

  const checkinPath = booking.checkin_token
    ? `/h/${hotelSlug}/checkin/${booking.checkin_token}`
    : null;
  const stayPath = booking.checkin_token
    ? `/h/${hotelSlug}/mi-estadia/${booking.checkin_token}`
    : null;

  if (guests.length === 0) {
    return (
      <div className="mt-3">
        <Alert
          tone="warning"
          title="El huésped todavía no completó los datos"
          action={
            checkinPath ? (
              <>
                <Link
                  href={checkinPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-brand-800 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-700"
                >
                  Completar datos
                </Link>
                <CopyCheckinLink path={checkinPath} />
                {stayPath && (
                  <>
                    <CopyCheckinLink
                      path={stayPath}
                      label="Copiar enlace de Mi estadía"
                    />
                    <Link
                      href={stayPath}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                    >
                      Ver como huésped
                    </Link>
                  </>
                )}
              </>
            ) : undefined
          }
        >
          Todavía no cargó los nombres de las personas que vienen.
        </Alert>
      </div>
    );
  }

  const arrived = guests.filter((guest) => guest.arrived_at).length;

  return (
    <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3">
      <p className="text-xs font-medium text-stone-700">
        {arrived} de {guests.length} llegaron
        {arrived < guests.length ? ` · faltan ${guests.length - arrived}` : " · completo"}
      </p>
      {stayPath && (
        <div className="mt-2 flex flex-wrap gap-2">
          <CopyCheckinLink
            path={stayPath}
            label="Copiar enlace de Mi estadía"
          />
          <Link
            href={stayPath}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
          >
            Ver como huésped
          </Link>
        </div>
      )}
      {canOperate && arrived < guests.length && (
        <form action={markAllGuestsArrived} className="mt-2">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="bookingCode" value={booking.code} />
          {tab && <input type="hidden" name="tab" value={tab} />}
          <Button type="submit" size="sm">
            Llegaron todos ({guests.length - arrived}{" "}
            {guests.length - arrived === 1 ? "restante" : "restantes"})
          </Button>
        </form>
      )}
      <ul className="mt-2 space-y-1.5">
        {guests.map((guest) => (
          <li
            key={guest.id}
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <span className={guest.arrived_at ? "text-emerald-800" : "text-stone-700"}>
              {titleCaseName(guest.full_name)}
              {guest.document_number ? (
                <span className="ml-1 text-xs text-stone-500">
                  ({guest.document_type?.toUpperCase() ?? "Doc."}{" "}
                  {guest.document_number})
                </span>
              ) : null}
              {guest.arrived_at ? " ✓" : ""}
            </span>
            {canOperate && (
              <form action={markGuestArrival}>
                <input type="hidden" name="hotelId" value={hotelId} />
                <input type="hidden" name="guestId" value={guest.id} />
                <input type="hidden" name="bookingCode" value={booking.code} />
                {tab && <input type="hidden" name="tab" value={tab} />}
                <input
                  type="hidden"
                  name="arrived"
                  value={guest.arrived_at ? "0" : "1"}
                />
                <Button
                  type="submit"
                  variant={guest.arrived_at ? "secondary" : "ghost"}
                  size="sm"
                  className={
                    guest.arrived_at
                      ? ""
                      : "border border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  }
                >
                  {guest.arrived_at ? "Desmarcar" : "Llegó"}
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CheckInForm({
  booking,
  hotelId,
  canPay,
  tab,
  suggestedDepositCents,
  depositPercent,
}: {
  booking: BookingRow;
  hotelId: string;
  canPay: boolean;
  tab?: string;
  suggestedDepositCents?: number | null;
  depositPercent?: number | null;
}) {
  return (
    <form action={checkIn} className="mt-3 flex flex-wrap items-end gap-2">
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={booking.id} />
      <input type="hidden" name="bookingCode" value={booking.code} />
      {tab && <input type="hidden" name="tab" value={tab} />}
      {canPay && (
        <>
          <label className="text-xs text-stone-600">
            Seña ($)
            <input
              name="amountPesos"
              type="number"
              min="0"
              step="0.01"
              placeholder="0"
              defaultValue={
                suggestedDepositCents ? (suggestedDepositCents / 100).toFixed(2) : undefined
              }
              className="mt-1 w-28 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
            />
            {suggestedDepositCents != null && depositPercent != null && (
              <span className="mt-1 block text-[11px] text-stone-500">
                Sugerido: {pesos(suggestedDepositCents)} ({depositPercent}%). Podés cambiarlo o dejarlo en 0.
              </span>
            )}
          </label>
          <select
            aria-label="Método de la seña"
            name="method"
            className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-stone-900"
          >
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </>
      )}
      <Button type="submit" size="sm">
        Check-in
      </Button>
    </form>
  );
}

export default async function ReceptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    error?: string;
    ok?: string;
    code?: string;
    pin?: string;
    tab?: string;
    reissued?: string;
  }>;
}) {
  const { hotelId } = await params;
  const { error, ok, code, pin, tab, reissued } = await searchParams;
  const activeTab =
    tab === "salidas" || tab === "en-casa" ? tab : "llegadas";

  const hotel = await requirePermission(hotelId, "reception", "view");
  const canOperate = can(hotel.permissions, "reception", "operate");
  const canPay = can(hotel.permissions, "payments", "create");
  const canAddCharge = can(hotel.permissions, "charges", "add");
  const canVoidCharge = can(hotel.permissions, "charges", "void");

  const searchCode = (code ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");

  const supabase = await createClient();

  const { data: hotelSettingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const chargeRequiresAdult =
    ((hotelSettingsRow?.settings ?? {}) as { pos_charge_requires_adult?: boolean | null })
      .pos_charge_requires_adult ?? false;
  const chargeRequiresPin =
    ((hotelSettingsRow?.settings ?? {}) as { pos_charge_requires_pin?: boolean | null })
      .pos_charge_requires_pin ?? false;
  const oneTimeCodesEnabled =
    ((hotelSettingsRow?.settings ?? {}) as { one_time_charge_codes_enabled?: boolean | null })
      .one_time_charge_codes_enabled ?? false;
  // Seña sugerida al hacer check-in: porcentaje configurable del hotel
  // (mismo deposit_percent que la seña web). Sin porcentaje, sin sugerencia.
  const checkinDepositPercent =
    ((hotelSettingsRow?.settings ?? {}) as { deposit_percent?: number | null }).deposit_percent ??
    null;
  const suggestedFor = (totalCents: number) =>
    suggestedCheckinDepositCents(totalCents, checkinDepositPercent);

  const select =
    "id, guest_id, code, check_in, check_out, status, total_cents, invoice_number, adults, children, checkin_token, charge_pin_locked_at, guests(full_name), booking_rooms(id, room_id, check_in, check_out, status, rooms(code)), payments(amount_cents), booking_charges(id, description, amount_cents, source, pos_sale_id, voided_at, requested_by, request_channel, one_time_code_id), booking_guests(id, position, full_name, document_type, document_number, arrived_at)";

  const { data } = await supabase
    .from("bookings")
    .select(select)
    .eq("hotel_id", hotelId)
    .in("status", ["confirmed", "checked_in"])
    .order("check_in", { ascending: true });

  const bookings = (data ?? []) as unknown as BookingRow[];

  // Recurrente: estadías finalizadas anteriores del mismo huésped.
  const { data: pastStays } = await supabase
    .from("bookings")
    .select("id, guest_id")
    .eq("hotel_id", hotelId)
    .eq("status", "checked_out");
  const pastByGuest = new Map<string, string[]>();
  for (const row of (pastStays ?? []) as Array<{ id: string; guest_id: string | null }>) {
    if (!row.guest_id) continue;
    const list = pastByGuest.get(row.guest_id) ?? [];
    list.push(row.id);
    pastByGuest.set(row.guest_id, list);
  }
  const isRecurrent = (b: BookingRow) =>
    !!b.guest_id &&
    (pastByGuest.get(b.guest_id) ?? []).some((pastId) => pastId !== b.id);

  const { data: importantNotesData } = await supabase
    .from("shift_notes")
    .select("id, body, created_at")
    .eq("hotel_id", hotelId)
    .eq("priority", "important")
    .is("resolved_at", null)
    .order("created_at", { ascending: true })
    .limit(10);
  const importantNotes = (importantNotesData ?? []) as Array<{
    id: string;
    body: string;
    created_at: string;
  }>;
  const canResolveNotes = can(hotel.permissions, "notes", "resolve");

  const today = hotelToday(hotel.timezone);

  const arrivals = bookings.filter(
    (b) => b.status === "confirmed" && b.check_in === today,
  );
  const departures = bookings.filter(
    (b) => b.status === "checked_in" && b.check_out === today,
  );
  // En casa = check-in hecho y la estadía incluye hoy (coherente con Ocupación).
  const inHouse = bookings.filter(
    (b) =>
      b.status === "checked_in" && b.check_in <= today && today < b.check_out,
  );

  // Ocupación de hoy: habitaciones activas con huéspedes en casa.
  const { data: activeRooms } = await supabase
    .from("rooms")
    .select("id")
    .eq("hotel_id", hotelId)
    .eq("status", "active");
  const totalRooms = activeRooms?.length ?? 0;
  const occupiedRooms = new Set(
    inHouse.flatMap((b) => currentLines(b.booking_rooms, today).map((line) => line.room_id)),
  ).size;
  const occupancyPct =
    totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0;

  // Búsqueda por código (recepción escanea el QR del huésped).
  let found: BookingRow[] = [];
  if (searchCode) {
    const { data: matches } = await supabase
      .from("bookings")
      .select(select)
      .eq("hotel_id", hotelId)
      .ilike("code", `%${searchCode}%`)
      .in("status", ["pending", "confirmed", "checked_in"])
      .order("check_in", { ascending: false })
      .limit(5);
    found = (matches ?? []) as unknown as BookingRow[];
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `https://${host}` : "";

  const qrByBooking = new Map<string, string>();
  await Promise.all(
    [...bookings, ...found].map(async (booking) => {
      qrByBooking.set(
        booking.id,
        await qrDataURL(`${origin}${receptionBookingPath(hotelId, booking.code)}`),
      );
    }),
  );

  function BookingCard({
    booking,
    showQr = false,
    children,
  }: {
    booking: BookingRow;
    showQr?: boolean;
    children?: React.ReactNode;
  }) {
    const balance = balanceOf(booking);
    const people = booking.adults + booking.children;
    return (
      <li className="px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs text-stone-500">{booking.code}</p>
            <p className="font-mono text-xl font-semibold tracking-tight">
              {currentLines(booking.booking_rooms, today)
                .map((line) => line.rooms?.code ?? "?")
                .join(", ")}
            </p>
            <p className="mt-0.5 text-sm font-medium">
              {titleCaseName(booking.guests?.full_name) || "—"}
            </p>
            <p className="text-xs text-stone-500">
              {people} {people === 1 ? "persona" : "personas"} ·{" "}
              {formatStayRange(booking.check_in, booking.check_out)}
              {booking.check_out === today && booking.status === "checked_in"
                ? " · sale hoy"
                : ""}
            </p>
          </div>
          <div className="flex items-start gap-3">
            <div className="text-right">
              <p className="text-sm font-medium">
                Total {pesos(booking.total_cents)}
                {balance > 0 && <> · Pendiente {pesos(balance)}</>}
              </p>
              <div className="mt-1 flex flex-wrap justify-end gap-1">
                <PaymentBadge balance={balance} />
                {isRecurrent(booking) && <Badge tone="info">Recurrente</Badge>}
                {booking.charge_pin_locked_at && (
                  <Badge tone="danger">Código bloqueado</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-stone-500">
                {STATUS_LABELS[booking.status] ?? booking.status}
              </p>
              {children && <div className="mt-2 flex justify-end">{children}</div>}
            </div>
            {showQr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrByBooking.get(booking.id)}
                alt={`QR ${booking.code}`}
                width={64}
                height={64}
                title="QR de check-in"
              />
            )}
          </div>
        </div>

        <GuestList
          booking={booking}
          hotelId={hotelId}
          hotelSlug={hotel.hotelSlug}
          canOperate={canOperate}
          tab={activeTab}
        />

        <details className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-stone-900">
            Cuenta · Saldo {pesos(balance)}
          </summary>
          <div className="mt-2 space-y-1">
          <p className="flex items-center justify-between">
            <span className="text-stone-600">Alojamiento</span>
            <span>{pesos(booking.total_cents)}</span>
          </p>
          {booking.booking_charges.map((charge) => (
            <div key={charge.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className={charge.voided_at ? "text-stone-400 line-through" : ""}>
                  {charge.description}
                </span>
                {chargeRequestLabel(charge.requested_by, charge.request_channel) && (
                  <span className="ml-2 text-xs text-stone-500">
                    ({chargeRequestLabel(charge.requested_by, charge.request_channel)})
                  </span>
                )}
                {charge.one_time_code_id && (
                  <span className="ml-2 text-xs font-medium text-emerald-700">
                    Autorizado por {booking.guests?.full_name ?? "el titular"}
                  </span>
                )}
                {charge.pos_sale_id && (
                  <Link
                    href={`/dashboard/${hotelId}/comercio/ticket/${charge.pos_sale_id}`}
                    className="ml-2 text-xs font-medium text-brand-800 underline"
                  >
                    Ver ticket
                  </Link>
                )}
                {charge.voided_at && (
                  <span className="ml-2">
                    <Badge tone="neutral">Anulado</Badge>
                  </span>
                )}
              </span>
              <span className={`flex items-center gap-2 ${charge.voided_at ? "text-stone-400 line-through" : ""}`}>
                {pesos(charge.amount_cents)}
                {canVoidCharge && !charge.voided_at && charge.source === "manual" && (
                  <form action={voidBookingCharge} className="flex items-center gap-1">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="chargeId" value={charge.id} />
                    <input type="hidden" name="bookingCode" value={booking.code} />
                    <input type="hidden" name="tab" value={activeTab} />
                    <input
                      name="voidReason"
                      required
                      placeholder="Motivo"
                      aria-label="Motivo de anulación"
                      className="w-28 rounded border border-stone-300 px-1.5 py-1 text-xs outline-none focus:border-stone-900"
                    />
                    <Button type="submit" variant="danger" size="sm">
                      Anular
                    </Button>
                  </form>
                )}
              </span>
            </div>
          ))}
          <p className="flex items-center justify-between">
            <span className="text-stone-600">Pagos</span>
            <span>
              {accountSummary(booking).paymentsCents > 0 ? "−" : ""}
              {pesos(accountSummary(booking).paymentsCents)}
            </span>
          </p>
          <p className="flex items-center justify-between border-t border-stone-200 pt-1 font-semibold">
            <span>Saldo</span>
            <span>{pesos(balance)}</span>
          </p>
          {booking.invoice_number && (
            <p className="text-xs text-stone-500">
              N° de comprobante: {booking.invoice_number}
            </p>
          )}
          {canAddCharge && booking.status === "checked_in" && (
            <form action={addBookingCharge} className="flex flex-wrap items-end gap-2 pt-1">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="bookingCode" value={booking.code} />
              <input type="hidden" name="tab" value={activeTab} />
              <label className="min-w-44 flex-1 text-xs text-stone-600">
                Nuevo consumo: concepto
                <input
                  name="description"
                  required
                  placeholder="Ej. lavandería"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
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
                  className="mt-1 w-24 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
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
                    className="mt-1 w-40 rounded-lg border border-stone-300 px-2 py-1.5 text-sm tracking-widest outline-none focus:border-stone-900"
                  />
                </label>
              )}
              <Button type="submit" variant="secondary" size="sm">
                Cargar consumo
              </Button>
            </form>
          )}
          {chargeRequiresPin && canOperate && booking.status === "checked_in" && (
            <form action={issueChargePin} className="flex flex-wrap items-end gap-2 pt-1">
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="bookingCode" value={booking.code} />
              <input type="hidden" name="tab" value={activeTab} />
              <label className="min-w-44 flex-1 text-xs text-stone-600">
                Motivo de la reemisión
                <input
                  name="reason"
                  required
                  minLength={3}
                  maxLength={200}
                  placeholder="Ej. perdió la tarjeta"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
                />
              </label>
              <Button type="submit" variant="ghost" size="sm">
                Reemitir código de cargo
              </Button>
            </form>
          )}
          </div>
        </details>
      </li>
    );
  }

  function CheckoutActions({ booking }: { booking: BookingRow }) {
    const balance = balanceOf(booking);
    return (
      <div className="mt-3 flex flex-wrap items-end gap-2">
        {canPay && balance > 0 && (
          <form action={registerPayment} className="flex items-end gap-2">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="bookingId" value={booking.id} />
            <input type="hidden" name="bookingCode" value={booking.code} />
            <input type="hidden" name="tab" value={activeTab} />
            <label className="text-xs text-stone-600">
              Cobrar ($)
              <input
                name="amountPesos"
                type="number"
                min="0"
                step="0.01"
                className="mt-1 w-28 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
              />
            </label>
            <select
              aria-label="Método de cobro"
              name="method"
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-stone-900"
            >
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <Button type="submit" variant="secondary" size="sm">
              Cobrar
            </Button>
          </form>
        )}
        <form action={checkOut} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="bookingCode" value={booking.code} />
          <input type="hidden" name="tab" value={activeTab} />
          <p className="w-full text-xs text-stone-500">
            Este detalle no es una factura. Emití la factura correspondiente
            con el sistema de facturación del hotel.
          </p>
          {balance > 0 && (
            <>
              <p className="w-full text-xs font-medium text-amber-800">
                Queda un saldo pendiente de {pesos(balance)}. Para continuar
                igual, escribí el motivo.
              </p>
              <label className="text-xs text-stone-600">
                Motivo para continuar con saldo
                <input
                  name="balanceReason"
                  required
                  placeholder="Ej. paga por transferencia mañana"
                  className="mt-1 w-52 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
                />
              </label>
            </>
          )}
          <label className="text-xs text-stone-600">
            N° de comprobante (opcional)
            <input
              name="invoiceNumber"
              placeholder="B 0003-00001234"
              maxLength={40}
              className="mt-1 w-44 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
            />
          </label>
          <Button type="submit" size="sm">
            Check-out
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Refresco automático: llegadas y check-ins nuevos sin recargar a mano. */}
      <AutoRefresh />
      <PageHeader
        title="Recepción"
        description="Llegadas, salidas y huéspedes en casa."
        actions={
          <div className="flex items-center gap-2">
          {canOperate && <ScanSessionLauncher hotelId={hotelId} />}
          <Link
            href={`/dashboard/${hotelId}/reception/movil`}
            target="_blank"
            rel="noopener noreferrer"
            title="Pantalla liviana para el celular: escanear el pase y validar llegadas"
            className="inline-flex h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium transition-colors hover:bg-stone-100"
          >
            Recepción móvil
          </Link>
          <form
            method="get"
            action={`/dashboard/${hotelId}/reception`}
            className="flex items-center gap-2"
          >
            <label className="sr-only" htmlFor="reception-code">
              Buscar por número de reserva
            </label>
            <input
              id="reception-code"
              name="code"
              defaultValue={searchCode}
              placeholder="RG-000123"
              className="h-11 w-36 rounded-lg border border-stone-300 bg-white px-3 font-mono text-sm outline-none focus:border-stone-900"
            />
            <Button type="submit" size="sm" className="h-11">
              Buscar
            </Button>
            {searchCode && (
              <Link
                href={`/dashboard/${hotelId}/reception`}
                className="text-sm text-stone-600 underline hover:text-stone-900"
              >
                Limpiar
              </Link>
            )}
          </form>
          </div>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}
      {reissued && canOperate && (
        <form action={whatsappStayPin} data-testid="pin-reissued">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={reissued} />
          <Button type="submit" variant="secondary" size="sm">
            Enviar enlace de «Mi estadía» por WhatsApp
          </Button>
        </form>
      )}

      {importantNotes.length > 0 && (
        <Alert
          tone="warning"
          title={`${importantNotes.length} novedades importantes sin resolver`}
        >
          <ul className="space-y-2">
            {importantNotes.map((note) => (
              <li key={note.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium">{note.body}</span>{" "}
                  <span className="text-xs text-amber-800">
                    {new Intl.DateTimeFormat("es-AR", {
                      timeZone: hotel.timezone,
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    }).format(new Date(note.created_at))}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {canResolveNotes && (
                    <form action={resolveShiftNote}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="noteId" value={note.id} />
                      <input type="hidden" name="day" value="" />
                      <Button type="submit" variant="secondary" size="sm">
                        Resolver
                      </Button>
                    </form>
                  )}
                  <Link
                    href={`/dashboard/${hotelId}/novedades`}
                    className="text-xs font-medium text-brand-800 underline"
                  >
                    Ver todas
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {pin && canOperate && (
        <section
          id="charge-pin-card"
          className="mx-auto w-full max-w-sm rounded-2xl border border-brand-200 bg-brand-50 p-5 text-center shadow-sm"
        >
          <style>{`
            @media print {
              body * { visibility: hidden; }
              #charge-pin-card, #charge-pin-card * { visibility: visible; }
              #charge-pin-card {
                position: absolute; left: 0; top: 0; width: 85mm;
                border: none; box-shadow: none; background: white;
              }
              @page { size: 85mm auto; margin: 3mm; }
            }
          `}</style>
          <p className="text-sm font-bold">{hotel.hotelName}</p>
          <p className="mt-1 text-xs font-medium uppercase tracking-wide text-stone-500">
            Código para cargos a la habitación
          </p>
          <p className="mt-3 font-mono text-4xl font-bold tracking-[0.3em]">{pin}</p>
          {(() => {
            const match = [...bookings, ...found].find((b) => b.code === searchCode);
            if (!match) return null;
            const rooms = currentLines(match.booking_rooms, today)
              .map((l) => l.rooms?.code ?? "?")
              .join(", ");
            const surname = match.guests?.full_name
              ? (match.guests.full_name.trim().split(/\s+/).pop() ?? "")
              : "";
            return (
              <p className="mt-2 text-sm text-stone-600">
                Habitación {rooms}
                {surname ? ` · ${surname}` : ""} · {match.code}
              </p>
            );
          })()}
          <p className="mt-3 text-xs leading-relaxed text-stone-600">
            Guardá este código: te lo van a pedir para cargar consumos a tu
            habitación (cafetería o room service, también por teléfono). Sin
            el código no se puede cargar a la cuenta.
          </p>
          <div className="mt-4 flex items-center justify-center gap-3 print:hidden">
            <PrintButton label="Imprimir tarjeta" />
            <Link
              href={`/dashboard/${hotelId}/reception?tab=${activeTab}${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`}
              className="text-xs text-stone-500 underline hover:text-stone-900"
            >
              Cerrar tarjeta
            </Link>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Link
          href={`/dashboard/${hotelId}/reception?tab=llegadas${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`}
          className="transition-transform hover:-translate-y-0.5"
          title="Ver llegadas de hoy"
        >
          <StatCard label="Llegadas hoy" value={String(arrivals.length)} />
        </Link>
        <Link
          href={`/dashboard/${hotelId}/reception?tab=salidas${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`}
          className="transition-transform hover:-translate-y-0.5"
          title="Ver salidas de hoy"
        >
          <StatCard label="Salidas hoy" value={String(departures.length)} />
        </Link>
        <Link
          href={`/dashboard/${hotelId}/reception?tab=en-casa${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`}
          className="transition-transform hover:-translate-y-0.5"
          title="Ver huéspedes en casa"
        >
          <StatCard label="En casa" value={String(inHouse.length)} />
        </Link>
        <Link
          href={`/dashboard/${hotelId}/reception?tab=en-casa${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`}
          className="transition-transform hover:-translate-y-0.5"
          title="Ver huéspedes en casa"
        >
          {/* «Ocupación hoy» (Paquete 20, Fase C): la foto de hoy, con huéspedes
              en casa; la ocupación de un período está en Reportes. */}
          <StatCard
            label="Ocupación hoy"
            value={`${occupancyPct}%`}
            hint={`${occupiedRooms} de ${totalRooms} habitaciones con huéspedes en casa`}
          />
        </Link>
      </div>

      {searchCode && (
        <section className="space-y-3">
          <h2 className="font-brand text-lg font-semibold text-[#1C2624]">
            Resultado de la búsqueda ({found.length})
          </h2>
          {found.length === 0 ? (
            <EmptyState
              title="Sin resultados"
              description="No encontramos una reserva con ese código."
            />
          ) : (
            <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
              {found.map((booking) => (
                <BookingCard key={booking.id} booking={booking} showQr>
                  {canOperate && booking.status === "confirmed" && (
                    <CheckInForm booking={booking} hotelId={hotelId} canPay={canPay} tab={activeTab} suggestedDepositCents={suggestedFor(booking.total_cents)} depositPercent={checkinDepositPercent} />
                  )}
                </BookingCard>
              ))}
            </ul>
          )}
        </section>
      )}

      <Tabs
        tone="accent"
        label="Listas de recepción"
        activeId={activeTab}
        tabs={[
          {
            id: "llegadas",
            label: "Llegadas hoy",
            count: arrivals.length,
            href: `/dashboard/${hotelId}/reception?tab=llegadas${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
          },
          {
            id: "salidas",
            label: "Salidas hoy",
            count: departures.length,
            href: `/dashboard/${hotelId}/reception?tab=salidas${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
          },
          {
            id: "en-casa",
            label: "En casa",
            count: inHouse.length,
            href: `/dashboard/${hotelId}/reception?tab=en-casa${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
          },
        ]}
      />

      {activeTab === "llegadas" && (
      <section className="space-y-3">
        {arrivals.length === 0 ? (
          <EmptyState title="Todavía no hay llegadas" description="No hay llegadas para hoy." />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {arrivals.map((booking) => (
              <BookingCard key={booking.id} booking={booking} showQr>
                {canOperate && (
                  <CheckInForm booking={booking} hotelId={hotelId} canPay={canPay} tab={activeTab} suggestedDepositCents={suggestedFor(booking.total_cents)} depositPercent={checkinDepositPercent} />
                )}
              </BookingCard>
            ))}
          </ul>
        )}
      </section>
      )}

      {activeTab === "salidas" && (
      <section className="space-y-3">
        {departures.length === 0 ? (
          <EmptyState title="Sin salidas hoy" description="Ninguna estadía termina hoy." />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {departures.map((booking) => (
              <BookingCard key={booking.id} booking={booking}>
                {canOperate && <CheckoutActions booking={booking} />}
              </BookingCard>
            ))}
          </ul>
        )}
      </section>
      )}

      {activeTab === "en-casa" && (
      <section className="space-y-3">
        {inHouse.length === 0 ? (
          <EmptyState title="Todavía no hay huéspedes en casa" description="Cuando hagas un check-in, aparece acá." />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {inHouse.map((booking) => (
              <BookingCard key={booking.id} booking={booking}>
                {canOperate && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {currentLines(booking.booking_rooms, today)
                      .filter((line) => line.check_in <= today && today < line.check_out)
                      .map((line) => (
                        <Link
                          key={line.id}
                          href={`/dashboard/${hotelId}/reception/traslado/${line.id}`}
                          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium transition-colors hover:bg-stone-100"
                        >
                          Trasladar de la {line.rooms?.code ?? "habitación"}
                        </Link>
                      ))}
                  </div>
                )}
                {canOperate && <CheckoutActions booking={booking} />}
              </BookingCard>
            ))}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}
