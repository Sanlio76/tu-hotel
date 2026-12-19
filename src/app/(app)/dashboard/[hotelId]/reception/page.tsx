import { headers } from "next/headers";
import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { accountSummary } from "@/lib/booking-account";
import { receptionBookingPath } from "@/lib/checkin";
import { currentLines } from "@/lib/booking-lines";
import { hotelToday } from "@/lib/hotel-today";
import { titleCaseName } from "@/lib/format";
import { formatGuestPinRenewalBadge } from "@/lib/guest-pin-renewal";
import { formatStayRange } from "@/lib/date-format";
import { can } from "@/lib/permissions";
import { suggestedCheckinDepositCents } from "@/lib/payment-registration";
import { qrDataURL } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { sanitizeIlike } from "@/lib/pagination";
import { pesos } from "@/lib/website";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { StatCard } from "@/components/ui/stat-card";

import { PrintButton } from "@/components/ui/print-button";

import {
  checkIn,
  checkOut,
  issueChargePin,
  markAllGuestsArrived,
  markGuestArrival,
  registerPayment,
  saveBookingGuests,
  whatsappStayPin,
} from "./actions";
import { AutoRefresh } from "./auto-refresh";
import { resolveShiftNote } from "../novedades/actions";
import { ScanSessionLauncher } from "./scan-session";
import { ReceptionSearchForm } from "./search-form";
import { CopyCheckinLink } from "./copy-checkin-link";
import { RegisterPaymentForm } from "../bookings/cuenta/[bookingId]/register-payment-form";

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
  guest_pin_renewals_count: number;
  guest_pin_last_renewed_at: string | null;
  guests: { full_name: string; phone: string | null } | null;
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

// Franja de estado (N2 operativa, paleta A): igual criterio que en Reservas.
const STATUS_BAR: Record<string, string> = {
  pending: "bg-amber-600",
  confirmed: "bg-emerald-700",
  checked_in: "bg-brand-800",
  checked_out: "bg-stone-400",
};

function balanceOf(booking: BookingRow): number {
  return accountSummary(booking).balanceCents;
}

function PaymentBadge({ balance }: { balance: number }) {
  if (balance === 0)
    return (
      <Badge tone="success" solid>
        Pagado
      </Badge>
    );
  if (balance > 0)
    return (
      <Badge tone="warning" solid>
        Pendiente {pesos(balance)}
      </Badge>
    );
  return (
    <Badge tone="danger" solid title="Revisar antes del check-out">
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
  stayQr,
  stayUrl,
}: {
  booking: BookingRow;
  hotelId: string;
  hotelSlug: string;
  canOperate: boolean;
  tab?: string;
  stayQr?: string | null;
  stayUrl?: string | null;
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

  const expectedCount = booking.adults + booking.children;
  const guestsByPosition = new Map(guests.map((g) => [g.position, g]));
  // Con una sola persona no hace falta cargar nombres: es el titular de la ficha.
  const namesForm = canOperate && expectedCount > 1 ? (
    <form action={saveBookingGuests} className="mt-3 space-y-2">
      <input type="hidden" name="hotelId" value={hotelId} />
      <input type="hidden" name="bookingId" value={booking.id} />
      <input type="hidden" name="bookingCode" value={booking.code} />
      {tab && <input type="hidden" name="tab" value={tab} />}
      <p className="text-xs font-semibold text-stone-700">
        Personas de la reserva ({expectedCount})
      </p>
      {Array.from({ length: expectedCount }, (_, i) => i + 1).map((pos) => (
        <div key={pos} className="flex flex-wrap gap-2">
          <input
            name={`guestName${pos}`}
            defaultValue={
              guestsByPosition.get(pos)?.full_name ??
              (pos === 1 ? (booking.guests?.full_name ?? "") : "")
            }
            placeholder={pos === 1 ? "Titular" : `Persona ${pos}`}
            aria-label={`Nombre persona ${pos}`}
            className="w-44 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
          <input
            name={`guestDoc${pos}`}
            defaultValue={guestsByPosition.get(pos)?.document_number ?? ""}
            placeholder="Documento"
            aria-label={`Documento persona ${pos}`}
            className="w-36 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
        </div>
      ))}
      <Button type="submit" size="sm">
        Guardar personas
      </Button>
    </form>
  ) : null;

  const stayQrDetails = stayQr && stayUrl ? (
    <details className="min-w-0">
      <summary
        className={`cursor-pointer list-none ${buttonClass("secondary", "sm")} [&::-webkit-details-marker]:hidden`}
      >
        QR
      </summary>
      <div className="mt-2 flex max-w-full flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-3">
        <details>
          <summary
            className="cursor-pointer list-none [&::-webkit-details-marker]:hidden"
            aria-label="Ampliar QR de Mi Estadía"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={stayQr} alt={`QR Mi Estadía ${booking.code}`} width={140} height={140} />
          </summary>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={stayQr}
            alt={`QR Mi Estadía ${booking.code} ampliado`}
            width={320}
            height={320}
            className="mt-2 rounded-lg border border-stone-200"
          />
        </details>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-stone-700">Portal del huésped</p>
          <p className="mt-1 font-mono text-xs break-all text-stone-500">{stayUrl}</p>
          <p className="mt-1 text-xs text-stone-500">
            Escaneá con tu celular o tocá el QR para agrandarlo.
          </p>
        </div>
      </div>
    </details>
  ) : null;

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
                  className={buttonClass("primary", "sm")}
                >
                  Completar datos
                </Link>
                {stayQrDetails}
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
                      className={buttonClass("secondary", "sm")}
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
        {stayPath && canOperate && (
          <form action={whatsappStayPin} className="mt-2 flex flex-wrap items-end gap-2">
            <input type="hidden" name="hotelId" value={hotelId} />
            <input type="hidden" name="bookingId" value={booking.id} />
            <input type="hidden" name="kind" value="stay" />
            <label className="text-xs text-stone-600">
              WhatsApp del huésped
              <input
                name="phone"
                type="tel"
                inputMode="tel"
                placeholder="Celular para enviar el enlace"
                defaultValue={booking.guests?.phone ?? ""}
                className="mt-1 block w-52 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
            <Button type="submit" variant="secondary" size="sm">
              Enviar por WhatsApp
            </Button>
          </form>
        )}
        {namesForm}
      </div>
    );
  }

  const arrived = guests.filter((guest) => guest.arrived_at).length;

  // Con todas las personas adentro, el control de llegadas ya no hace falta en la tarjeta.
  if (arrived === guests.length) return null;

  return (
    <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3">
      <p className="text-xs font-medium text-stone-700">
        {arrived} de {guests.length} llegaron
        {arrived < guests.length ? ` · faltan ${guests.length - arrived}` : " · completo"}
      </p>
      {stayPath && (
        <div className="mt-2 flex flex-wrap gap-2">
          {stayQrDetails}
          <CopyCheckinLink
            path={stayPath}
            label="Copiar enlace de Mi estadía"
          />
          <Link
            href={stayPath}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass("secondary", "sm")}
          >
            Ver como huésped
          </Link>
        </div>
      )}
      {stayPath && canOperate && (
        <form action={whatsappStayPin} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="kind" value="stay" />
          <label className="text-xs text-stone-600">
            WhatsApp del huésped
            <input
              name="phone"
              type="tel"
              inputMode="tel"
              placeholder="Celular para enviar el enlace"
              defaultValue={booking.guests?.phone ?? ""}
              className="mt-1 block w-52 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
            />
          </label>
          <Button type="submit" variant="secondary" size="sm">
            Enviar por WhatsApp
          </Button>
        </form>
      )}
      {canOperate && arrived < guests.length && (
        <form action={markAllGuestsArrived} className="mt-2">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="bookingCode" value={booking.code} />
          {tab && <input type="hidden" name="tab" value={tab} />}
          <Button type="submit" size="sm">
            Llegaron todos
          </Button>
        </form>
      )}
      <ul className="mt-2 space-y-1.5">
        {guests.map((guest) => (
          <li key={guest.id} className="text-sm">
            {canOperate ? (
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
                <button
                  type="submit"
                  aria-label={guest.arrived_at ? "Desmarcar llegada" : "Marcar llegada"}
                  className="flex w-full items-center gap-2 text-left"
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 20,
                      height: 20,
                      flexShrink: 0,
                      display: "inline-grid",
                      placeItems: "center",
                      border: "2px solid #047857",
                      borderRadius: 5,
                      background: guest.arrived_at ? "#047857" : "transparent",
                      color: "#fff",
                      fontSize: 14,
                      lineHeight: 1,
                    }}
                  >
                    {guest.arrived_at ? "✓" : ""}
                  </span>
                  <span
                    className={`min-w-0 flex-1 ${guest.arrived_at ? "text-emerald-800" : "text-stone-700"}`}
                  >
                    {titleCaseName(guest.full_name)}
                    {guest.document_number ? (
                      <span className="ml-1 text-xs text-stone-500">
                        ({guest.document_type?.toUpperCase() ?? "Doc."}{" "}
                        {guest.document_number})
                      </span>
                    ) : null}
                    {guest.arrived_at ? " ✓" : ""}
                  </span>
                </button>
              </form>
            ) : (
              <span
                className={`min-w-0 ${guest.arrived_at ? "text-emerald-800" : "text-stone-700"}`}
              >
                {titleCaseName(guest.full_name)}
                {guest.document_number ? (
                  <span className="ml-1 text-xs text-stone-500">
                    ({guest.document_type?.toUpperCase() ?? "Doc."}{" "}
                    {guest.document_number})
                  </span>
                ) : null}
                {guest.arrived_at ? " ✓" : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
      {namesForm}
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
              className="mt-1 w-28 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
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
            className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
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
    tab === "salidas" || tab === "en-casa" || tab === "pronto" ? tab : "llegadas";

  const hotel = await requirePermission(hotelId, "reception", "view");
  const canOperate = can(hotel.permissions, "reception", "operate");
  const canPay = can(hotel.permissions, "payments", "create");

  const searchCode = (code ?? "").trim();

  const supabase = await createClient();

  const { data: hotelSettingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const chargeRequiresPin =
    ((hotelSettingsRow?.settings ?? {}) as { pos_charge_requires_pin?: boolean | null })
      .pos_charge_requires_pin ?? false;
  // Seña sugerida al hacer check-in: porcentaje configurable del hotel
  // (mismo deposit_percent que la seña web). Sin porcentaje, sin sugerencia.
  const checkinDepositPercent =
    ((hotelSettingsRow?.settings ?? {}) as { deposit_percent?: number | null }).deposit_percent ??
    null;
  const suggestedFor = (totalCents: number) =>
    suggestedCheckinDepositCents(totalCents, checkinDepositPercent);

  const select =
    "id, guest_id, code, check_in, check_out, status, total_cents, invoice_number, adults, children, checkin_token, charge_pin_locked_at, guest_pin_renewals_count, guest_pin_last_renewed_at, guests(full_name, phone), booking_rooms(id, room_id, check_in, check_out, status, rooms(code)), payments(amount_cents), booking_charges(id, description, amount_cents, source, pos_sale_id, voided_at, requested_by, request_channel, one_time_code_id), booking_guests(id, position, full_name, document_type, document_number, arrived_at)";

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
  // Llegan pronto = confirmadas para mañana (preparación anticipada).
  const tomorrow = (() => {
    const [y, m, d] = today.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
  })();
  const arrivingSoon = bookings.filter(
    (b) => b.status === "confirmed" && b.check_in === tomorrow,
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

  // Búsqueda por código, huésped (nombre/email/teléfono) o habitación.
  let found: BookingRow[] = [];
  if (searchCode) {
    const safe = sanitizeIlike(searchCode);
    const { data: guestHits } = await supabase
      .from("guests")
      .select("id")
      .eq("hotel_id", hotelId)
      .or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`)
      .limit(50);
    const guestIds = ((guestHits ?? []) as Array<{ id: string }>).map((g) => g.id);
    const { data: roomHits } = await supabase
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .ilike("code", `%${safe}%`)
      .limit(50);
    const roomIds = ((roomHits ?? []) as Array<{ id: string }>).map((r) => r.id);
    let bookingIdsByRoom: string[] = [];
    if (roomIds.length > 0) {
      const { data: lineHits } = await supabase
        .from("booking_rooms")
        .select("booking_id")
        .eq("hotel_id", hotelId)
        .in("room_id", roomIds)
        .limit(200);
      bookingIdsByRoom = [
        ...new Set(((lineHits ?? []) as Array<{ booking_id: string }>).map((l) => l.booking_id)),
      ];
    }
    const orParts = [`code.ilike.%${safe}%`];
    if (guestIds.length > 0) orParts.push(`guest_id.in.(${guestIds.join(",")})`);
    if (bookingIdsByRoom.length > 0) orParts.push(`id.in.(${bookingIdsByRoom.join(",")})`);
    const { data: matches } = await supabase
      .from("bookings")
      .select(select)
      .eq("hotel_id", hotelId)
      .or(orParts.join(","))
      .in("status", ["pending", "confirmed", "checked_in"])
      .order("check_in", { ascending: false })
      .limit(10);
    found = (matches ?? []) as unknown as BookingRow[];
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const origin = host ? `https://${host}` : "";

  const qrByBooking = new Map<string, string>();
  const stayQrByBooking = new Map<string, string>();
  await Promise.all(
    [...bookings, ...found].map(async (booking) => {
      qrByBooking.set(
        booking.id,
        await qrDataURL(`${origin}${receptionBookingPath(hotelId, booking.code)}`),
      );
      if (booking.checkin_token) {
        stayQrByBooking.set(
          booking.id,
          await qrDataURL(
            `${origin}/h/${hotel.hotelSlug}/mi-estadia/${booking.checkin_token}`,
          ),
        );
      }
    }),
  );

  function BookingCard({
    booking,
    showQr = false,
    headerAction,
    children,
  }: {
    booking: BookingRow;
    showQr?: boolean;
    headerAction?: React.ReactNode;
    children?: React.ReactNode;
  }) {
    const balance = balanceOf(booking);
    const people = booking.adults + booking.children;
    // A refinado: avatar con iniciales para escanear la lista de un vistazo.
    const nameParts = (booking.guests?.full_name ?? "").trim().split(/\s+/).filter(Boolean);
    const initials =
      nameParts.length > 0
        ? (nameParts[0]![0]! + (nameParts[nameParts.length - 1]![0] ?? "")).toUpperCase()
        : "—";
    const renewalBadge =
      booking.status === "checked_in"
        ? formatGuestPinRenewalBadge(
            booking.guest_pin_renewals_count,
            booking.guest_pin_last_renewed_at,
            hotel.timezone ?? "America/Argentina/Buenos_Aires",
          )
        : null;
    return (
      <li className="relative px-5 py-4">
        <span
          aria-hidden="true"
          className={`absolute top-0 bottom-0 left-0 w-2 ${STATUS_BAR[booking.status] ?? "bg-stone-300"}`}
        />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-800 ring-1 ring-brand-100"
            >
              {initials}
            </span>
            <div>
              <p className="font-mono text-[11px] tracking-wide text-stone-500 uppercase">
                {booking.code}
              </p>
              <p className="font-mono text-xl font-semibold tracking-tight tabular-nums">
                {currentLines(booking.booking_rooms, today)
                  .map((line) => line.rooms?.code ?? "?")
                  .join(", ")}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-stone-900">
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
          </div>
          <div className="flex items-start gap-3">
            <div className="text-right">
              {headerAction && <div className="flex justify-end">{headerAction}</div>}
              <p className="font-mono text-sm font-medium tabular-nums">
                Total {pesos(booking.total_cents)}
                {balance > 0 && <> · Pendiente {pesos(balance)}</>}
              </p>
              <div className="mt-1 flex flex-wrap justify-end gap-1">
                <PaymentBadge balance={balance} />
                {booking.status === "checked_in" && booking.booking_guests.length > 0 &&
                  (booking.booking_guests.every((g) => g.arrived_at) ? (
                    <Badge tone="success" solid>
                      todos
                    </Badge>
                  ) : (
                    <Badge tone="warning" solid>
                      faltan llegar
                    </Badge>
                  ))}
                {isRecurrent(booking) && <Badge tone="info">Recurrente</Badge>}
                {booking.charge_pin_locked_at && (
                  <Badge tone="danger" solid>
                    Código bloqueado
                  </Badge>
                )}
                {renewalBadge && (
                  <span data-testid="guest-pin-renewal-badge">
                    <Badge tone="info" solid>
                      {renewalBadge}
                    </Badge>
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-stone-500">
                {STATUS_LABELS[booking.status] ?? booking.status}
              </p>
              {chargeRequiresPin && canOperate && booking.status === "checked_in" && (
                <form action={issueChargePin} className="mt-2 flex flex-col items-end gap-1">
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <input type="hidden" name="bookingCode" value={booking.code} />
                  <input type="hidden" name="tab" value={activeTab} />
                  <label className="text-xs text-stone-600">
                    Motivo de la reemisión
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={200}
                      placeholder="Ej. perdió la tarjeta"
                      className="mt-1 block w-44 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                    />
                  </label>
                  <Button type="submit" variant="ghost" size="sm">
                    Reemitir código de cargo
                  </Button>
                </form>
              )}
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
          stayQr={stayQrByBooking.get(booking.id) ?? null}
          stayUrl={
            booking.checkin_token
              ? `${origin}/h/${hotel.hotelSlug}/mi-estadia/${booking.checkin_token}`
              : null
          }
        />

      </li>
    );
  }

  function CheckoutActions({ booking }: { booking: BookingRow }) {
    const balance = balanceOf(booking);
    return (
      <div className="mt-3 flex flex-wrap items-end gap-2">
        {canPay && balance > 0 && (
          <RegisterPaymentForm
            hotelId={hotelId}
            bookingId={booking.id}
            balanceCents={balance}
            action={registerPayment}
            bookingCode={booking.code}
            tab={activeTab}
          />
        )}
        <Link
          href={`/dashboard/${hotelId}/bookings/cuenta/${booking.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass("secondary", "sm")}
        >
          Ver cuenta completa
        </Link>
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
                  className="mt-1 w-52 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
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
              className="mt-1 w-44 rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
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
            className={buttonClass("secondary", "lg")}
          >
            Recepción móvil
          </Link>
          <ReceptionSearchForm hotelId={hotelId} defaultValue={searchCode} />
          {searchCode && (
            <Link
              href={`/dashboard/${hotelId}/reception`}
              className="text-sm text-stone-600 underline hover:text-stone-900"
            >
              Limpiar
            </Link>
          )}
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
            const match = [...bookings, ...found].find(
              (b) => b.code === searchCode.toUpperCase(),
            );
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
              description="No encontramos una reserva con ese código, huésped o habitación."
            />
          ) : (
            <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              {found.map((booking) => (
                <BookingCard
                  key={booking.id}
                  booking={booking}
                  showQr
                  headerAction={
                    canOperate && booking.status === "checked_in" ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        {currentLines(booking.booking_rooms, today)
                          .filter((line) => line.check_in <= today && today < line.check_out)
                          .map((line) => (
                            <Link
                              key={line.id}
                              href={`/dashboard/${hotelId}/reception/traslado/${line.id}`}
                              className={buttonClass("secondary", "md")}
                            >
                              Trasladar de la {line.rooms?.code ?? "habitación"}
                            </Link>
                          ))}
                      </div>
                    ) : undefined
                  }
                >
                  {canOperate && booking.status === "confirmed" && (
                    <CheckInForm booking={booking} hotelId={hotelId} canPay={canPay} tab={activeTab} suggestedDepositCents={suggestedFor(booking.total_cents)} depositPercent={checkinDepositPercent} />
                  )}
                  {canOperate && booking.status === "checked_in" && (
                    <CheckoutActions booking={booking} />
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
            id: "pronto",
            label: "Llegan pronto",
            count: arrivingSoon.length,
            href: `/dashboard/${hotelId}/reception?tab=pronto${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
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
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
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

      {activeTab === "pronto" && (
      <section className="space-y-3">
        {arrivingSoon.length === 0 ? (
          <EmptyState title="Sin llegadas para mañana" description="Ninguna reserva confirmada para mañana." />
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            {arrivingSoon.map((booking) => (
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
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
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
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            {inHouse.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                headerAction={
                  canOperate ? (
                    <div className="flex flex-wrap justify-end gap-2">
                      {currentLines(booking.booking_rooms, today)
                        .filter((line) => line.check_in <= today && today < line.check_out)
                        .map((line) => (
                          <Link
                            key={line.id}
                            href={`/dashboard/${hotelId}/reception/traslado/${line.id}`}
                            className={buttonClass("secondary", "md")}
                          >
                            Trasladar de la {line.rooms?.code ?? "habitación"}
                          </Link>
                        ))}
                    </div>
                  ) : undefined
                }
              >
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
