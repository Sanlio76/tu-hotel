import { headers } from "next/headers";
import Link from "next/link";
import { Bricolage_Grotesque, Inter } from "next/font/google";

import { requirePermission } from "@/lib/auth/session";
import { accountSummary } from "@/lib/booking-account";
import { receptionBookingPath } from "@/lib/checkin";
import { currentLines } from "@/lib/booking-lines";
import { hotelToday } from "@/lib/hotel-today";
import { titleCaseName } from "@/lib/format";
import { formatStayRange } from "@/lib/date-format";
import {
  classifyReceptionBooking,
  daysBetweenDates,
  receptionListBadge,
} from "@/lib/reception-lists";
import { formatGuestPinRenewalBadge } from "@/lib/guest-pin-renewal";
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
import { Tabs } from "@/components/ui/tabs";
import { ActionBar } from "@/components/ui/action-bar";
import { ReceptionBookingCard, type BookingCardAction } from "./booking-card";
import "./reception-tokens.css";

import { PrintButton } from "@/components/ui/print-button";

import {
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
import { MobileReceptionSearchButton, ReceptionSearchForm } from "./search-form";
import { MobileMenuButton } from "../../../sidebar";
import { CheckInForm } from "./checkin-form";
import { CopyCheckinLink } from "./copy-checkin-link";
import { RegisterPaymentForm } from "../bookings/cuenta/[bookingId]/register-payment-form";
import { CheckoutForm } from "@/components/checkout-form";

// Tipografías de la etapa 1 de Recepción (láminas aprobadas): se cargan
// solo para esta pantalla y se exponen como variables para los tokens.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["800"],
  variable: "--font-bricolage",
});
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
});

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

function balanceOf(booking: BookingRow): number {
  return accountSummary(booking).balanceCents;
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
  // Solo en reservas confirmadas o en casa: la RPC `save_booking_guests`
  // (0149) rechaza el resto (p. ej. una `pending` encontrada por búsqueda).
  const namesForm =
    canOperate &&
    expectedCount > 1 &&
    (booking.status === "confirmed" || booking.status === "checked_in") ? (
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
            className="w-44 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
          <input
            name={`guestDoc${pos}`}
            defaultValue={guestsByPosition.get(pos)?.document_number ?? ""}
            placeholder="Documento"
            aria-label={`Documento persona ${pos}`}
            className="w-36 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
          />
        </div>
      ))}
      <Button type="submit" size="touch">
        Guardar personas
      </Button>
    </form>
  ) : null;

  const stayQrDetails = stayQr && stayUrl ? (
    <details className="min-w-0">
      <summary
        className={`cursor-pointer list-none ${buttonClass("accentOutline", "touch")} [&::-webkit-details-marker]:hidden`}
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
                  className={buttonClass("primary", "touch")}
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
                      className={buttonClass("accentOutline", "touch")}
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
                className="mt-1 block w-52 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
              />
            </label>
            <Button type="submit" variant="accentOutline" size="touch">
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
        Llegadas: {arrived} de {guests.length}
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
            className={buttonClass("accentOutline", "touch")}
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
              className="mt-1 block w-52 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
            />
          </label>
          <Button type="submit" variant="accentOutline" size="touch">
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
          <Button type="submit" size="touch">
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

  // Clasificación por pestaña (helper puro): Llegadas incluye ingresos
  // atrasados, Salidas incluye vencidas y En casa a los anticipados; cada
  // reserva cae en una sola lista. La ocupación de hoy sigue filtrando por
  // líneas vigentes a hoy (`currentLines`), así que los anticipados no suman.
  const arrivals = bookings.filter((b) => classifyReceptionBooking(b, today) === "arrivals");
  const departures = bookings.filter((b) => classifyReceptionBooking(b, today) === "departures");
  const inHouse = bookings.filter((b) => classifyReceptionBooking(b, today) === "inHouse");
  const arrivingSoon = bookings.filter(
    (b) => classifyReceptionBooking(b, today) === "arrivingSoon",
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
    defaultOpen = false,
    headerAction,
    children,
  }: {
    booking: BookingRow;
    showQr?: boolean;
    defaultOpen?: boolean;
    headerAction?: React.ReactNode;
    children?: React.ReactNode;
  }) {
    const balance = balanceOf(booking);
    const people = booking.adults + booking.children;
    const nights = daysBetweenDates(booking.check_in, booking.check_out);
    const roomLabel =
      currentLines(booking.booking_rooms, today)
        .map((line) => line.rooms?.code ?? "?")
        .join(", ") || "—";
    const listBadge = receptionListBadge(booking, today);
    const isLateArrival = booking.status === "confirmed" && booking.check_in < today;
    const renewalBadge =
      booking.status === "checked_in"
        ? formatGuestPinRenewalBadge(
            booking.guest_pin_renewals_count,
            booking.guest_pin_last_renewed_at,
            hotel.timezone ?? "America/Argentina/Buenos_Aires",
          )
        : null;
    const arrivedCount = booking.booking_guests.filter((guest) => guest.arrived_at).length;
    const guestsCount = booking.booking_guests.length;
    const allArrived = guestsCount > 0 && arrivedCount === guestsCount;
    const stayText = `${people} ${people === 1 ? "persona" : "personas"} · ${nights} ${nights === 1 ? "noche" : "noches"}`;
    // Una sola línea de estado con la fila cerrada (lámina celular):
    // pago + situación («Atrasada 12 días», «0 de 3 llegaron», «Faltan llegar»…).
    const lateDays =
      booking.status === "confirmed" ? daysBetweenDates(booking.check_in, today) : 0;
    const overdueDays =
      booking.status === "checked_in" ? daysBetweenDates(booking.check_out, today) : 0;
    const statePart =
      booking.status === "confirmed"
        ? guestsCount > 0 && arrivedCount < guestsCount
          ? `${arrivedCount} de ${guestsCount} llegaron`
          : isLateArrival
            ? `Atrasada ${lateDays} ${lateDays === 1 ? "día" : "días"}`
            : ""
        : booking.status === "checked_in"
          ? booking.check_out < today
            ? `Vencida hace ${overdueDays} ${overdueDays === 1 ? "día" : "días"}`
            : booking.check_out === today
              ? "Sale hoy"
              : guestsCount > 0 && arrivedCount < guestsCount
                ? "Faltan llegar"
                : ""
          : "";

    const guestInfo = (
      <span className="block min-w-0">
        <span className="block line-clamp-2 text-base leading-snug font-bold break-words text-[var(--rec-ink,#1C2624)]">
          {titleCaseName(booking.guests?.full_name) || "—"}
        </span>
        <span className="mt-0.5 hidden text-[13px] text-[var(--rec-muted,#5C6663)] lg:block">
          <span className="font-mono">{booking.code}</span>
          {isRecurrent(booking) ? (
            <>
              {" · "}
              <Badge tone="info">Recurrente</Badge>
            </>
          ) : null}
        </span>
        <span className="mt-0.5 block text-[13px] text-[var(--rec-muted,#5C6663)] lg:hidden">
          {stayText}
        </span>
      </span>
    );

    const stayInfo = <span className="block text-sm text-[var(--rec-ink,#1C2624)]">{stayText}</span>;

    const paymentInfo = (
      <span className="flex flex-wrap items-baseline gap-x-1 text-[13px] leading-snug lg:flex-col lg:flex-nowrap lg:items-start lg:gap-x-0 lg:gap-y-0.5">
        <span
          title={balance < 0 ? "Revisar antes del check-out" : undefined}
          className={`shrink-0 whitespace-nowrap font-bold ${
            balance > 0
              ? "text-[var(--rec-debt,#9A3B12)]"
              : balance < 0
                ? "text-[var(--rec-block-ink,#8A2414)]"
                : "text-[var(--rec-ink,#1C2624)]"
          }`}
        >
          {balance > 0
            ? `Debe ${pesos(balance)}`
            : balance < 0
              ? `Cobrado de más ${pesos(-balance)}`
              : "Pagado"}
        </span>
        {statePart ? (
          <>
            <span
              aria-hidden="true"
              className="whitespace-nowrap text-[var(--rec-muted,#5C6663)] lg:hidden"
            >
              ·
            </span>
            <span className="shrink-0 whitespace-nowrap text-[var(--rec-muted,#5C6663)]">
              {statePart}
            </span>
          </>
        ) : null}
        {booking.charge_pin_locked_at ? (
          <span className="inline-flex align-middle">
            <Badge tone="danger">Código bloqueado</Badge>
          </span>
        ) : null}
      </span>
    );

    // Código, insignias y enlaces secundarios: solo en el detalle abierto.
    const detailBadges = (
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {listBadge ? <Badge tone="warning">{listBadge}</Badge> : null}
        {booking.status === "checked_in" && guestsCount > 0 && allArrived ? (
          <Badge tone="success">todos</Badge>
        ) : null}
        {isRecurrent(booking) ? <Badge tone="info">Recurrente</Badge> : null}
        {renewalBadge ? (
          <span data-testid="guest-pin-renewal-badge">
            <Badge tone="info">{renewalBadge}</Badge>
          </span>
        ) : null}
        {isLateArrival ? (
          <Link
            href={`/dashboard/${hotelId}/bookings#booking-${booking.code}`}
            className="text-xs font-medium text-[var(--rec-accent,#134E48)] underline"
          >
            Ver en Reservas
          </Link>
        ) : null}
      </div>
    );

    const pinZone =
      chargeRequiresPin && canOperate && booking.status === "checked_in" ? (
        <form
          action={issueChargePin}
          className="flex flex-wrap items-end gap-2 rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-accent-soft,#E7EFED)] p-3"
        >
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
              className="mt-1 block w-44 min-h-[var(--rec-control-h,44px)] rounded-lg border border-stone-300 px-2 py-1.5 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
            />
          </label>
          <Button type="submit" variant="accentOutline" size="touch">
            Reemitir código de cargo
          </Button>
        </form>
      ) : undefined;

    const actions: BookingCardAction[] = [];
    if (canOperate && booking.status === "checked_in") {
      if (chargeRequiresPin) actions.push({ kind: "toggle-pin", label: "Código" });
      actions.push({
        kind: "link",
        label: "Cuenta",
        href: `/dashboard/${hotelId}/bookings/cuenta/${booking.id}`,
        external: true,
        title: "Ver cuenta completa",
      });
      actions.push({ kind: "toggle-detail", label: "Check-out" });
    } else if (canOperate && booking.status === "confirmed") {
      actions.push({ kind: "toggle-detail", label: "Check-in" });
    }

    return (
      <ReceptionBookingCard
        roomLabel={roomLabel}
        guestInfo={guestInfo}
        stayInfo={stayInfo}
        paymentInfo={paymentInfo}
        actions={actions}
        actionsLayout={booking.status === "checked_in" ? "grid-mobile" : "row"}
        headerActions={headerAction}
        detailLabel={booking.code}
        defaultOpen={defaultOpen}
        storageKey={`${hotelId}:${booking.id}`}
        pinZone={pinZone}
        detail={
          <>
            <p className="mb-2 text-xs text-[var(--rec-muted,#5C6663)]">
              {booking.code} · {STATUS_LABELS[booking.status] ?? booking.status} ·{" "}
              {formatStayRange(booking.check_in, booking.check_out)} · Total{" "}
              {pesos(booking.total_cents)}
            </p>
            {detailBadges}
            {showQr ? (
              <div className="mb-3 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrByBooking.get(booking.id)}
                  alt={`QR ${booking.code}`}
                  width={64}
                  height={64}
                  title="QR de check-in"
                />
                <span className="text-xs text-[var(--rec-muted,#5C6663)]">QR de check-in</span>
              </div>
            ) : null}
            {children}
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
          </>
        }
      />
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
          className={buttonClass("accentOutline", "touch")}
        >
          Ver cuenta completa
        </Link>
        <CheckoutForm
          action={checkOut}
          hotelId={hotelId}
          bookingId={booking.id}
          bookingCode={booking.code}
          balanceCents={balance}
          tab={activeTab}
        />
      </div>
    );
  }

  // Fecha en español correcto («Martes 22 de diciembre»): Intl en este
  // entorno devuelve «Martes, 22 De Diciembre», así que se arma a mano.
  const [todayY, todayM, todayD] = today.split("-").map(Number);
  const weekdayIdx = new Date(Date.UTC(todayY!, todayM! - 1, todayD!)).getUTCDay();
  const WEEKDAY_LONG = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const WEEKDAY_SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const MONTH_LONG = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
  ];
  const MONTH_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const shortToday = `${WEEKDAY_SHORT[weekdayIdx]} ${todayD} ${MONTH_SHORT[todayM! - 1]}`;
  const longToday = `${WEEKDAY_LONG[weekdayIdx]} ${todayD} de ${MONTH_LONG[todayM! - 1]}`;

  return (
    <div
      className={`${inter.variable} ${bricolage.variable} reception-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`}
    >
      {/* Refresco automático: llegadas y check-ins nuevos sin recargar a mano. */}
      <AutoRefresh />
      <header className="flex items-start justify-between gap-3">
        <MobileMenuButton />
        <div className="min-w-0 flex-1">
          <h1 className="rec-display text-[26px] leading-none font-extrabold text-[var(--rec-ink,#1C2624)] sm:text-3xl">
            Recepción
          </h1>
          <p
            className="mt-1.5 text-[13px] text-[var(--rec-muted,#5C6663)]"
            title={`${occupiedRooms} de ${totalRooms} habitaciones con huéspedes en casa`}
          >
            <span className="sm:hidden">{shortToday} · </span>
            <span className="hidden sm:inline">{longToday} · </span>
            <span>Ocupación hoy</span>{" "}
            <strong className="font-semibold text-[var(--rec-ink,#1C2624)]">{occupancyPct}%</strong>
            <span className="hidden lg:inline">
              {" "}
              ({occupiedRooms} de {totalRooms} habitaciones con huéspedes en casa)
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <MobileReceptionSearchButton hotelId={hotelId} defaultValue={searchCode} />
          <div className="hidden sm:block">
            <ReceptionSearchForm hotelId={hotelId} defaultValue={searchCode} />
          </div>
          <span className="hidden sm:inline-flex">
            <Link
              href={`/dashboard/${hotelId}/reception/movil`}
              target="_blank"
              rel="noopener noreferrer"
              title="Pantalla liviana para el celular: escanear el pase y validar llegadas"
              className={buttonClass("accentOutline", "touch")}
            >
              Recepción móvil
            </Link>
          </span>
          {canOperate ? (
            <div className="hidden sm:block">
              <ScanSessionLauncher hotelId={hotelId} />
            </div>
          ) : null}
        </div>
      </header>
      {searchCode ? (
        <p>
          <Link
            href={`/dashboard/${hotelId}/reception`}
            className="text-sm text-[var(--rec-muted,#5C6663)] underline hover:text-[var(--rec-ink,#1C2624)]"
          >
            Limpiar
          </Link>
        </p>
      ) : null}

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}
      {reissued && canOperate && (
        <form action={whatsappStayPin} data-testid="pin-reissued">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={reissued} />
          <Button type="submit" variant="accentOutline" size="touch">
            Enviar enlace de «Mi estadía» por WhatsApp
          </Button>
        </form>
      )}

      {importantNotes.length > 0 && (
        <section
          aria-label="Novedades importantes"
          className="rounded-[var(--rec-radius-card,18px)] bg-[var(--rec-warn-bg,#FFF6E0)] px-4 py-3 text-[var(--rec-warn-ink,#5C4200)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              <strong>
                {importantNotes.length === 1
                  ? "Novedad importante:"
                  : `${importantNotes.length} novedades importantes sin resolver`}
              </strong>
            </p>
            <Link
              href={`/dashboard/${hotelId}/novedades`}
              className="text-sm font-semibold underline"
            >
              Ver todas
            </Link>
          </div>
          <ul className="mt-2 space-y-2">
            {importantNotes.map((note) => (
              <li key={note.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 text-sm">
                  <span className="font-medium">{note.body}</span>{" "}
                  <span className="text-xs">
                    {new Intl.DateTimeFormat("es-AR", {
                      timeZone: hotel.timezone,
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    }).format(new Date(note.created_at))}
                  </span>
                </span>
                {canResolveNotes && (
                  <form action={resolveShiftNote}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="noteId" value={note.id} />
                    <input type="hidden" name="day" value="" />
                    <Button type="submit" variant="accentOutline" size="touch">
                      Resolver
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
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

      {searchCode && (
        <section className="space-y-3">
          <h2 className="rec-display text-lg font-extrabold text-[var(--rec-ink,#1C2624)]">
            Resultado de la búsqueda ({found.length})
          </h2>
          {found.length === 0 ? (
            <EmptyState
              title="Sin resultados"
              description="No encontramos una reserva con ese código, huésped o habitación."
            />
          ) : (
            <ul className="divide-y divide-[var(--rec-line,#E4E4DF)] overflow-hidden rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] shadow-sm">
              {found.map((booking) => (
                <BookingCard
                  key={booking.id}
                  booking={booking}
                  showQr
                  defaultOpen={found.length === 1}
                  headerAction={
                    canOperate && booking.status === "checked_in" ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        {currentLines(booking.booking_rooms, today)
                          .filter((line) => line.check_in <= today && today < line.check_out)
                          .map((line) => (
                            <Link
                              key={line.id}
                              href={`/dashboard/${hotelId}/reception/traslado/${line.id}`}
                              className={buttonClass("accentOutline", "touch")}
                            >
                              Cambiar hab.
                            </Link>
                          ))}
                      </div>
                    ) : undefined
                  }
                >
                  {canOperate && booking.status === "confirmed" && (
                    <CheckInForm bookingId={booking.id} bookingCode={booking.code} hotelId={hotelId} canPay={canPay} tab={activeTab} suggestedDepositCents={suggestedFor(booking.total_cents)} depositPercent={checkinDepositPercent} methods={METHODS} />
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
        tone="display"
        label="Listas de recepción"
        activeId={activeTab}
        tabs={[
          {
            id: "llegadas",
            label: "Llegan hoy",
            shortLabel: "Llegan",
            count: arrivals.length,
            href: `/dashboard/${hotelId}/reception?tab=llegadas${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
          },
          {
            id: "salidas",
            label: "Salen hoy",
            shortLabel: "Salen",
            count: departures.length,
            href: `/dashboard/${hotelId}/reception?tab=salidas${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
          },
          {
            id: "en-casa",
            label: "En casa",
            count: inHouse.length,
            href: `/dashboard/${hotelId}/reception?tab=en-casa${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
          },
          {
            id: "pronto",
            label: "Llegan pronto",
            shortLabel: "Pronto",
            count: arrivingSoon.length,
            href: `/dashboard/${hotelId}/reception?tab=pronto${searchCode ? `&code=${encodeURIComponent(searchCode)}` : ""}`,
          },
        ]}
      />

      {activeTab === "llegadas" && (
      <section className="space-y-3">
        {arrivals.length === 0 ? (
          <EmptyState title="Todavía no hay llegadas" description="No hay llegadas para hoy." />
        ) : (
          <ul className="divide-y divide-[var(--rec-line,#E4E4DF)] overflow-hidden rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] shadow-sm">
            <li
              aria-hidden="true"
              className="hidden items-center gap-x-3 px-5 py-3 text-[11px] font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase lg:flex"
            >
              <span className="w-[58px] shrink-0">Hab.</span>
              <span className="min-w-0 flex-1">Huésped</span>
              <span className="w-44 shrink-0">Estadía</span>
              <span className="basis-60 shrink-0">Pago y llegada</span>
              <span className="w-[104px] shrink-0" />
            </li>
            {arrivals.map((booking) => (
              <BookingCard key={booking.id} booking={booking} showQr>
                {canOperate && (
                  <CheckInForm bookingId={booking.id} bookingCode={booking.code} hotelId={hotelId} canPay={canPay} tab={activeTab} suggestedDepositCents={suggestedFor(booking.total_cents)} depositPercent={checkinDepositPercent} methods={METHODS} />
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
          <ul className="divide-y divide-[var(--rec-line,#E4E4DF)] overflow-hidden rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] shadow-sm">
            <li
              aria-hidden="true"
              className="hidden items-center gap-x-3 px-5 py-3 text-[11px] font-semibold tracking-wider text-[var(--rec-muted,#5C6663)] uppercase lg:flex"
            >
              <span className="w-[58px] shrink-0">Hab.</span>
              <span className="min-w-0 flex-1">Huésped</span>
              <span className="w-44 shrink-0">Estadía</span>
              <span className="basis-60 shrink-0">Pago y llegada</span>
              <span className="w-[104px] shrink-0" />
            </li>
            {arrivingSoon.map((booking) => (
              <BookingCard key={booking.id} booking={booking} showQr>
                {canOperate && (
                  <CheckInForm bookingId={booking.id} bookingCode={booking.code} hotelId={hotelId} canPay={canPay} tab={activeTab} suggestedDepositCents={suggestedFor(booking.total_cents)} depositPercent={checkinDepositPercent} methods={METHODS} />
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
          <ul className="divide-y divide-[var(--rec-line,#E4E4DF)] overflow-hidden rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] shadow-sm">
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
          <ul className="divide-y divide-[var(--rec-line,#E4E4DF)] overflow-hidden rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] shadow-sm">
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
                            className={buttonClass("accentOutline", "touch")}
                          >
                            Cambiar hab.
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
      {canOperate ? (
        <ActionBar className="sm:hidden">
          <Link
            href={`/dashboard/${hotelId}/reception/movil`}
            target="_blank"
            rel="noopener noreferrer"
            title="Pantalla liviana para el celular: escanear el pase y validar llegadas"
            className="flex min-h-[var(--rec-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--rec-radius-btn-lg,16px)] bg-[var(--rec-accent,#134E48)] text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 focus-visible:ring-offset-2"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" />
            </svg>
            Escanear pase
          </Link>
        </ActionBar>
      ) : null}
    </div>
  );
}
