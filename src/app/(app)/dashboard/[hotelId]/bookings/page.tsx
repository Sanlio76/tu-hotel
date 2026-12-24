import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { formatMoney, titleCaseName } from "@/lib/format";
import { accountSummary } from "@/lib/booking-account";
import { formatStayRange } from "@/lib/date-format";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { ActionBar } from "@/components/ui/action-bar";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { RoomNumber } from "@/components/ui/room-number";
import { Tabs } from "@/components/ui/tabs";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";
import { CheckoutForm } from "@/components/checkout-form";

import { bricolage, inter } from "../reception/fonts";
import { BookingActionsSheet } from "./booking-actions-sheet";
import "./bookings-tokens.css";

import {
  cancelBooking,
  checkOutBooking,
  confirmBooking,
  markNoShow,
  undoNoShow,
  requestReview,
} from "./actions";


const STATUS_TONE: Record<string, BadgeTone> = {
  pending: "warning",
  confirmed: "success",
  cancelled: "danger",
  expired: "neutral",
  checked_in: "success",
  checked_out: "neutral",
  no_show: "danger",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendiente",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
  expired: "Vencida",
  checked_in: "En hotel",
  checked_out: "Finalizada",
  no_show: "No show",
};

/**
 * Pestañas por estado (Paquete 20, Fase C). Cada pestaña agrupa estados; el
 * filtro viejo `?status=` sigue funcionando y abre la pestaña que lo contiene.
 */
const STATUS_TABS = [
  { id: "todas", label: "Todas", statuses: [] as string[] },
  { id: "pendientes", label: "Pendientes", statuses: ["pending"] },
  { id: "confirmadas", label: "Confirmadas", statuses: ["confirmed"] },
  { id: "en-hotel", label: "En hotel", statuses: ["checked_in"] },
  { id: "finalizadas", label: "Finalizadas", statuses: ["checked_out"] },
  { id: "canceladas", label: "Canceladas", statuses: ["cancelled", "expired", "no_show"] },
] as const;
type StatusTabId = (typeof STATUS_TABS)[number]["id"];

function tabForStatus(status: string): StatusTabId {
  return STATUS_TABS.find((t) => (t.statuses as readonly string[]).includes(status))?.id ?? "todas";
}

const ORIGIN_LABEL: Record<string, string> = {
  phone: "Teléfono",
  whatsapp: "WhatsApp",
  walk_in: "Walk-in",
  web: "Web",
  email: "Email",
  ota: "OTA",
};

type BookingRow = {
  id: string;
  guest_id: string | null;
  code: string;
  check_in: string;
  check_out: string;
  origin: string;
  status: string;
  total_cents: number;
  invoice_number: string | null;
  review_requested_at: string | null;
  guests: {
    full_name: string;
    phone: string | null;
    do_not_contact: boolean | null;
  } | null;
  booking_rooms: { room_id: string; rooms: { code: string } | null }[];
  payments: { amount_cents: number }[];
  booking_charges: {
    id: string;
    description: string;
    amount_cents: number;
    source: string;
    pos_sale_id: string | null;
    voided_at: string | null;
  }[];
};

function pesos(cents: number): string {
  return formatMoney(cents);
}

export default async function BookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{
    error?: string;
    ok?: string;
    q?: string;
    status?: string;
    tab?: string;
    page?: string;
  }>;
}) {
  const { hotelId } = await params;
  const bookingsParams = await searchParams;
  const { error, ok } = bookingsParams;
  const q = (bookingsParams.q ?? "").trim();
  const legacyStatus =
    bookingsParams.status && bookingsParams.status in STATUS_LABEL ? bookingsParams.status : "";
  const activeTab =
    STATUS_TABS.find((t) => t.id === bookingsParams.tab) ??
    STATUS_TABS.find((t) => t.id === tabForStatus(legacyStatus))!;
  const tabStatuses = activeTab.statuses as readonly string[];
  const pagination = parsePagination(bookingsParams, 25);

  const hotel = await requirePermission(hotelId, "bookings", "view");
  const canCreate = can(hotel.permissions, "bookings", "create");
  const canConfirm = can(hotel.permissions, "bookings", "edit");
  const canCancel = can(hotel.permissions, "bookings", "cancel");
  const canOperate = can(hotel.permissions, "reception", "operate");

  const supabase = await createClient();

  // Vence reservas pendientes vencidas antes de mostrar la lista
  // (respaldo bajo demanda; pg_cron lo automatiza cuando esté habilitado).
  await supabase.rpc("expire_pending_bookings_for_hotel", { p_hotel_id: hotelId });

  // Botón de arrepentimiento (0159): enlace con la cantidad sin resolver. Si la
  // tabla todavía no existe (pre-0159), la consulta falla y el enlace se muestra
  // sin conteo: esta pantalla tiene que seguir funcionando igual.
  const { count: withdrawalsOpen } = await supabase
    .from("withdrawal_requests")
    .select("id", { count: "exact", head: true })
    .eq("hotel_id", hotelId)
    .in("status", ["received", "in_review"]);

  // Filtros del servidor: texto (código, huésped o habitación) y estado, con paginación.
  let guestIdsForQuery: string[] = [];
  let bookingIdsByRoomForQuery: string[] = [];
  if (q) {
    const safe = sanitizeIlike(q);
    const { data: guestHits } = await supabase
      .from("guests")
      .select("id")
      .eq("hotel_id", hotelId)
      .or(
        `full_name.ilike.%${safe}%,email.ilike.%${safe}%,phone.ilike.%${safe}%`,
      )
      .limit(50);
    guestIdsForQuery = ((guestHits ?? []) as Array<{ id: string }>).map((g) => g.id);
    const { data: roomHits } = await supabase
      .from("rooms")
      .select("id")
      .eq("hotel_id", hotelId)
      .ilike("code", `%${safe}%`)
      .limit(50);
    const roomIds = ((roomHits ?? []) as Array<{ id: string }>).map((r) => r.id);
    if (roomIds.length > 0) {
      const { data: lineHits } = await supabase
        .from("booking_rooms")
        .select("booking_id")
        .eq("hotel_id", hotelId)
        .in("room_id", roomIds)
        .limit(200);
      bookingIdsByRoomForQuery = [
        ...new Set(
          ((lineHits ?? []) as Array<{ booking_id: string }>).map((l) => l.booking_id),
        ),
      ];
    }
  }

  const applyBookingFilters = <T extends object>(
    query: T,
    statuses: readonly string[] = tabStatuses,
  ): T => {
    let next = query as unknown as {
      eq: (c: string, v: string) => typeof next;
      in: (c: string, v: readonly string[]) => typeof next;
      or: (f: string) => typeof next;
    };
    next = next.eq("hotel_id", hotelId);
    if (statuses.length > 0) next = next.in("status", statuses);
    if (q) {
      const safe = sanitizeIlike(q);
      const parts = [`code.ilike.%${safe}%`];
      if (guestIdsForQuery.length > 0)
        parts.push(`guest_id.in.(${guestIdsForQuery.join(",")})`);
      if (bookingIdsByRoomForQuery.length > 0)
        parts.push(`id.in.(${bookingIdsByRoomForQuery.join(",")})`);
      next = next.or(parts.join(","));
    }
    return next as T;
  };

  // Contador por pestaña (respeta la búsqueda); «Todas» es la suma.
  const groupCounts = await Promise.all(
    STATUS_TABS.filter((t) => t.statuses.length > 0).map(async (t) => {
      const { count } = await applyBookingFilters(
        supabase.from("bookings").select("id", { count: "exact", head: true }),
        t.statuses,
      );
      return [t.id, count ?? 0] as const;
    }),
  );
  const countByTab = new Map<string, number>(groupCounts);
  countByTab.set(
    "todas",
    groupCounts.reduce((sum, [, n]) => sum + n, 0),
  );
  const total = countByTab.get(activeTab.id) ?? 0;
  const tabHref = (id: string) => {
    const search = new URLSearchParams();
    if (id !== "todas") search.set("tab", id);
    if (q) search.set("q", q);
    const qs = search.toString();
    return `/dashboard/${hotelId}/bookings${qs ? `?${qs}` : ""}`;
  };

  const { data } = await applyBookingFilters(
    supabase
      .from("bookings")
      // Sin `*`: charge_pin_hash no es legible para authenticated (0072).
      .select(
        "id, guest_id, code, check_in, check_out, origin, status, total_cents, invoice_number, review_requested_at, guests(full_name, phone, do_not_contact), booking_rooms(room_id, rooms(code)), payments(amount_cents), booking_charges(id, description, amount_cents, source, pos_sale_id, voided_at)",
      ),
  )
    .order("created_at", { ascending: false })
    .range(pagination.from, pagination.to - 1);

  const bookings = (data ?? []) as unknown as BookingRow[];

  // Recurrente: el huésped tiene estadías finalizadas anteriores a esta reserva.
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

  const { data: hotelSettingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const reviewUrl =
    ((hotelSettingsRow?.settings ?? {}) as { review_url?: string | null }).review_url ??
    null;
  const scopeClass = `${inter.variable} ${bricolage.variable} bookings-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`;

  return (
    <div className={scopeClass}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="res-display text-[26px] leading-none font-extrabold text-[var(--res-ink,#1C2624)] sm:text-3xl">
            Reservas
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--res-muted,#5C6663)]">
            {countByTab.get("todas") ?? total} reservas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            href={`/api/ical?hotelId=${hotelId}`}
            variant="accentOutline"
            size="touch"
          >
            Descargar iCal
          </Button>
          {canCreate && (
            <Button href={`/dashboard/${hotelId}/bookings/new`} size="touch">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" className="shrink-0">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Nueva reserva
            </Button>
          )}
        </div>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <p className="text-[13px]">
        <Link
          href={`/dashboard/${hotelId}/withdrawals`}
          className="font-semibold text-[var(--res-accent,#134E48)] underline underline-offset-2"
        >
          Botón de arrepentimiento
          {withdrawalsOpen != null &&
            ` (${withdrawalsOpen} sin resolver)`}
        </Link>
      </p>

      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 [&>nav>a]:flex-none">
        <Tabs
          tone="display"
          label="Estados de reserva"
          activeId={activeTab.id}
          tabs={STATUS_TABS.map((t) => ({
            id: t.id,
            label: t.label,
            shortLabel: t.id === "finalizadas" ? "Finaliz." : t.label,
            count: countByTab.get(t.id) ?? 0,
            href: tabHref(t.id),
          }))}
        />
      </div>

      {activeTab.id === "canceladas" && (
        <p className="text-sm text-stone-600">Incluye las reservas vencidas y las marcadas como no show.</p>
      )}

      <ListToolbar
        params={bookingsParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Código, huésped o habitación"
      />

      {bookings.length === 0 ? (
        <EmptyState
          title={
            q
              ? "Sin resultados con esa búsqueda"
              : activeTab.id !== "todas"
                ? `No hay reservas en «${activeTab.label}»`
                : "Todavía no hay reservas"
          }
          description={
            q
              ? "Probá con otro texto o limpiá la búsqueda."
              : activeTab.id !== "todas"
                ? "Mirá las otras pestañas."
                : "Creá la primera desde el botón de arriba."
          }
          action={
            canCreate ? (
              <Button href={`/dashboard/${hotelId}/bookings/new`} size="sm">
                Nueva reserva
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3 sm:space-y-0 sm:divide-y sm:divide-[var(--res-line,#E4E4DF)] sm:overflow-hidden sm:rounded-[var(--res-radius-card,18px)] sm:border sm:border-[var(--res-line,#E4E4DF)] sm:bg-[var(--res-surface,#FFFFFF)] sm:shadow-sm">
          {bookings.map((booking) => {
            const summary = accountSummary(booking);
            const roomsLabel = booking.booking_rooms
              .map((line) => line.rooms?.code ?? "?")
              .join(", ");
            const guestDisplay = titleCaseName(booking.guests?.full_name) || "—";
            const saldoText =
              summary.balanceCents > 0
                ? `Debe ${pesos(summary.balanceCents)}`
                : summary.balanceCents < 0
                  ? `Cobrado de más ${pesos(-summary.balanceCents)}`
                  : booking.status === "cancelled"
                    ? `Saldo ${pesos(0)}`
                    : "Pagado";
            const saldoClass =
              summary.balanceCents > 0
                ? "font-bold text-[var(--res-debt,#9A3B12)]"
                : summary.balanceCents < 0
                  ? "font-bold text-[#8A2414]"
                  : "font-semibold text-[var(--res-ink,#1C2624)]";
            const sheetRowTitle = "block font-bold text-[var(--res-ink,#1C2624)]";
            const sheetRowSub = "block text-sm text-[var(--res-muted,#5C6663)]";
            const sheetLinkClass =
              "block border-b border-[var(--res-line,#E4E4DF)] py-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40";
            const sheetContent = (
              <>
                <Link
                  href={`/dashboard/${hotelId}/bookings/cuenta/${booking.id}`}
                  className={sheetLinkClass}
                >
                  <span className={sheetRowTitle}>Ver detalle de cuenta</span>
                  <span className={sheetRowSub}>Pagos, consumos, pase y personas</span>
                </Link>
                {canOperate && booking.status === "confirmed" && (
                  <Link
                    href={`/dashboard/${hotelId}/reception/checkin/${booking.id}`}
                    className={sheetLinkClass}
                  >
                    <span className={sheetRowTitle}>Hacer check-in</span>
                    <span className={sheetRowSub}>Se abre la pantalla de Recepción</span>
                  </Link>
                )}
                {canOperate && (booking.status === "pending" || booking.status === "confirmed") && (
                  <details className="border-b border-[var(--res-line,#E4E4DF)]">
                    <summary className="cursor-pointer list-none py-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 [&::-webkit-details-marker]:hidden">
                      <span className={sheetRowTitle}>Marcar como no show</span>
                      <span className={sheetRowSub}>Libera la habitación; pide el motivo</span>
                    </summary>
                    <form action={markNoShow} className="space-y-2 pb-3">
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <p className="rounded-[var(--res-radius-btn,12px)] border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        Libera la habitación. Se puede deshacer mientras no se vuelva a vender.
                      </p>
                      <label className="block text-sm font-medium text-stone-700">
                        Motivo del no-show
                        <input
                          name="reason"
                          required
                          minLength={3}
                          maxLength={300}
                          aria-label="Motivo del no-show"
                          placeholder="Ej. no llegó ni avisó"
                          className="mt-1 block min-h-[var(--res-control-h,44px)] w-full rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
                        />
                      </label>
                      <button
                        type="submit"
                        className="flex min-h-[var(--res-primary-h,56px)] w-full items-center justify-center rounded-[var(--res-radius-btn-lg,16px)] bg-red-700 px-4 font-bold text-white shadow-sm outline-none hover:bg-red-600 focus-visible:ring-2 focus-visible:ring-red-600/40"
                      >
                        Confirmar no-show
                      </button>
                    </form>
                  </details>
                )}
                {canOperate && booking.status === "no_show" && (
                  <details className="border-b border-[var(--res-line,#E4E4DF)]">
                    <summary className="cursor-pointer list-none py-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 [&::-webkit-details-marker]:hidden">
                      <span className={sheetRowTitle}>Deshacer no-show</span>
                      <span className={sheetRowSub}>Vuelve a confirmada; pide el motivo</span>
                    </summary>
                    <form action={undoNoShow} className="space-y-2 pb-3">
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <label className="block text-sm font-medium text-stone-700">
                        Motivo para deshacer el no-show
                        <input
                          name="reason"
                          required
                          minLength={3}
                          maxLength={300}
                          aria-label="Motivo para deshacer el no-show"
                          placeholder="Ej. llegó tarde"
                          className="mt-1 block min-h-[var(--res-control-h,44px)] w-full rounded-[var(--res-radius-btn,12px)] border border-[var(--res-line,#E4E4DF)] bg-white px-3 text-sm text-[var(--res-ink,#1C2624)] outline-none focus:border-[var(--res-accent,#134E48)] focus:ring-2 focus:ring-brand-600/20"
                        />
                      </label>
                      <button type="submit" className={`${buttonClass("primary", "touch")} w-full`}>
                        Volver a confirmada
                      </button>
                    </form>
                  </details>
                )}
                {canOperate && booking.status === "checked_in" && (
                  <div className="border-b border-[var(--res-line,#E4E4DF)] py-3">
                    <p className={sheetRowTitle}>Check-out</p>
                    <div className="mt-2">
                      <CheckoutForm
                        action={checkOutBooking}
                        hotelId={hotelId}
                        bookingId={booking.id}
                        bookingCode={booking.code}
                        balanceCents={summary.balanceCents}
                      />
                    </div>
                  </div>
                )}
                {canOperate &&
                  booking.status === "checked_out" &&
                  reviewUrl &&
                  !booking.guests?.do_not_contact &&
                  (booking.review_requested_at ? (
                    <p className="border-b border-[var(--res-line,#E4E4DF)] py-3">
                      <Badge tone="success">
                        Reseña pedida{" "}
                        {new Date(booking.review_requested_at).toLocaleDateString("es-AR")}
                      </Badge>
                    </p>
                  ) : (
                    <form action={requestReview} className="border-b border-[var(--res-line,#E4E4DF)] py-3">
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <button type="submit" className={`${buttonClass("accentOutline", "touch")} w-full`}>
                        Pedir reseña
                      </button>
                    </form>
                  ))}
                {canCancel && ["pending", "confirmed"].includes(booking.status) && (
                  <form action={cancelBooking} className="pt-3">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <ConfirmSubmit
                      look="link"
                      label="Cancelar reserva"
                      question={`¿Cancelar la reserva ${booking.code}? Libera las habitaciones.`}
                      confirmLabel="Sí, cancelar reserva"
                    />
                    <p className={sheetRowSub}>Pide confirmación</p>
                  </form>
                )}
              </>
            );
            return (
              <li
                key={booking.id}
                id={`booking-${booking.code}`}
                className="scroll-mt-24 rounded-[var(--res-radius-card,18px)] border border-[var(--res-line,#E4E4DF)] bg-[var(--res-surface,#FFFFFF)] p-3 shadow-sm sm:rounded-none sm:border-0 sm:p-4 sm:shadow-none"
              >
                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 sm:grid-cols-[56px_minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.85fr)_auto_auto] sm:items-center">
                  <RoomNumber label={roomsLabel} />
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-[var(--res-ink,#1C2624)]">
                      {guestDisplay}
                    </p>
                    <p className="text-[13px] text-[var(--res-muted,#5C6663)] sm:hidden">
                      {formatStayRange(booking.check_in, booking.check_out)}
                    </p>
                    <p className="hidden flex-wrap items-center gap-2 text-[13px] text-[var(--res-muted,#5C6663)] sm:flex">
                      <span className="font-mono">{booking.code}</span> ·{" "}
                      {ORIGIN_LABEL[booking.origin] ?? booking.origin}
                      {isRecurrent(booking) && <Badge tone="info">Recurrente</Badge>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 sm:hidden">
                      <span className="font-mono text-[11px] tracking-wide text-[var(--res-muted,#5C6663)] uppercase">
                        {booking.code}
                      </span>
                      {isRecurrent(booking) && <Badge tone="info">Recurrente</Badge>}
                    </p>
                    <p className={`mt-0.5 text-sm sm:hidden ${saldoClass}`}>{saldoText}</p>
                  </div>
                  <div className="hidden min-w-0 sm:block">
                    <p className="font-semibold text-[var(--res-ink,#1C2624)]">
                      {formatStayRange(booking.check_in, booking.check_out)}
                    </p>
                  </div>
                  <div className="hidden sm:block">
                    <p className="font-bold tabular-nums text-[var(--res-ink,#1C2624)]">
                      {pesos(booking.total_cents)}
                    </p>
                    <p className={`text-sm ${saldoClass}`}>{saldoText}</p>
                  </div>
                  <div className="justify-self-end">
                    <Badge
                      tone={STATUS_TONE[booking.status] ?? "neutral"}
                      solid={booking.status === "checked_in"}
                    >
                      {STATUS_LABEL[booking.status] ?? booking.status}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 justify-self-end">
                    {canConfirm && booking.status === "pending" && (
                      <form action={confirmBooking}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <button type="submit" className={buttonClass("accentOutline", "touch")}>
                          Confirmar
                        </button>
                      </form>
                    )}
                    {canOperate && booking.status === "confirmed" && (
                      <Link
                        href={`/dashboard/${hotelId}/reception/checkin/${booking.id}`}
                        className={buttonClass("accentOutline", "touch")}
                      >
                        Check-in
                      </Link>
                    )}
                    <BookingActionsSheet
                      bookingCode={booking.code}
                      guestName={guestDisplay}
                      subtitle={`${booking.code} · Hab. ${roomsLabel} · ${STATUS_LABEL[booking.status] ?? booking.status}`}
                    >
                      {sheetContent}
                    </BookingActionsSheet>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canCreate && (
        <ActionBar className="sm:hidden">
          <Link
            href={`/dashboard/${hotelId}/bookings/new`}
            className="flex min-h-[var(--res-primary-h,56px)] w-full items-center justify-center gap-2 rounded-[var(--res-radius-btn-lg,16px)] bg-[var(--res-accent,#134E48)] px-4 text-base font-bold text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nueva reserva
          </Link>
        </ActionBar>
      )}
    </div>
  );
}
