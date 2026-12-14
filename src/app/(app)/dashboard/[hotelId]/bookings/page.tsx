import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { formatMoney, titleCaseName } from "@/lib/format";
import { accountSummary } from "@/lib/booking-account";
import { formatStayRange } from "@/lib/date-format";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Tabs } from "@/components/ui/tabs";
import { parsePagination, sanitizeIlike, totalPagesFor } from "@/lib/pagination";

import {
  cancelBooking,
  checkInBooking,
  checkOutBooking,
  confirmBooking,
  markNoShow,
  undoNoShow,
  requestReview,
} from "./actions";


const STATUS_TONE: Record<string, BadgeTone> = {
  pending: "warning",
  confirmed: "info",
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

  // Filtros del servidor: texto (código o huésped) y estado, con paginación.
  let guestIdsForQuery: string[] = [];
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
      next = next.or(
        guestIdsForQuery.length > 0
          ? `code.ilike.%${safe}%,guest_id.in.(${guestIdsForQuery.join(",")})`
          : `code.ilike.%${safe}%`,
      );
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

  return (
    <div className="space-y-8">
      <PageHeader
        title="Reservas"
        actions={
          <>
            <Button
              href={`/api/ical?hotelId=${hotelId}`}
              variant="secondary"
              size="sm"
            >
              Descargar iCal
            </Button>
            {canCreate && (
              <Button href={`/dashboard/${hotelId}/bookings/new`} size="sm">
                Nueva reserva
              </Button>
            )}
          </>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}

      <Tabs
        tone="accent"
        label="Estados de reserva"
        activeId={activeTab.id}
        tabs={STATUS_TABS.map((t) => ({
          id: t.id,
          label: t.label,
          count: countByTab.get(t.id) ?? 0,
          href: tabHref(t.id),
        }))}
      />

      {activeTab.id === "canceladas" && (
        <p className="text-sm text-stone-600">Incluye las reservas vencidas y las marcadas como no show.</p>
      )}

      <ListToolbar
        params={bookingsParams}
        total={total}
        page={pagination.page}
        totalPages={totalPagesFor(total, pagination.pageSize)}
        searchPlaceholder="Buscar por código o huésped…"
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
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
          {bookings.map((booking) => (
            <li key={booking.id} id={`booking-${booking.code}`} className="scroll-mt-24 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-medium">{booking.code}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium">
                    {titleCaseName(booking.guests?.full_name) || "—"}
                    {isRecurrent(booking) && <Badge tone="info">Recurrente</Badge>}
                  </p>
                  <p className="text-sm text-stone-500">
                    {formatStayRange(booking.check_in, booking.check_out)}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {booking.booking_rooms
                      .map((line) => line.rooms?.code ?? "?")
                      .join(", ")}
                  </p>
                  <div className="mt-3 max-w-md rounded-lg bg-stone-50 p-3 text-sm">
                    <p className="flex items-center justify-between font-medium">
                      Cuenta
                      <Link
                        href={`/dashboard/${hotelId}/bookings/cuenta/${booking.id}`}
                        className="text-xs font-medium text-brand-800 underline"
                      >
                        Detalle de cuenta
                      </Link>
                    </p>
                    <p className="mt-1 flex justify-between">
                      <span className="text-stone-600">Alojamiento</span>
                      <span>{pesos(booking.total_cents)}</span>
                    </p>
                    {booking.booking_charges.map((charge) => (
                      <p key={charge.id} className="flex justify-between gap-2">
                        <span className={charge.voided_at ? "text-stone-400 line-through" : ""}>
                          {charge.description}
                          {charge.pos_sale_id && (
                            <Link
                              href={`/dashboard/${hotelId}/comercio/ticket/${charge.pos_sale_id}`}
                              className="ml-2 text-xs text-brand-800 underline"
                            >
                              Ver ticket
                            </Link>
                          )}
                          {charge.voided_at && " (anulado)"}
                        </span>
                        <span className={charge.voided_at ? "text-stone-400 line-through" : ""}>
                          {pesos(charge.amount_cents)}
                        </span>
                      </p>
                    ))}
                    <p className="flex justify-between">
                      <span className="text-stone-600">Pagos</span>
                      <span>−{pesos(accountSummary(booking).paymentsCents)}</span>
                    </p>
                    <p className="flex justify-between border-t border-stone-200 pt-1 font-semibold">
                      <span>Saldo</span>
                      <span>{pesos(accountSummary(booking).balanceCents)}</span>
                    </p>
                    {booking.invoice_number && (
                      <p className="text-xs text-stone-500">
                        N° de comprobante: {booking.invoice_number}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <Badge tone={STATUS_TONE[booking.status] ?? "neutral"}>
                    {STATUS_LABEL[booking.status] ?? booking.status}
                  </Badge>
                  <p className="mt-2 text-sm font-medium">
                    {pesos(booking.total_cents)}
                  </p>
                  <p className="text-xs text-stone-500">
                    {ORIGIN_LABEL[booking.origin] ?? booking.origin}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {canConfirm && booking.status === "pending" && (
                  <form action={confirmBooking}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <button
                      type="submit"
                      className="rounded-lg border border-emerald-300 px-3 py-1 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-50"
                    >
                      Confirmar
                    </button>
                  </form>
                )}
                {canCancel && ["pending", "confirmed"].includes(booking.status) && (
                  <form action={cancelBooking}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <ConfirmSubmit
                      look="button"
                      label="Cancelar reserva"
                      question={`¿Cancelar la reserva ${booking.code}? Libera las habitaciones.`}
                      confirmLabel="Sí, cancelar reserva"
                    />
                  </form>
                )}
                {canOperate && booking.status === "confirmed" && (
                  <>
                    <form action={checkInBooking}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <input type="hidden" name="bookingCode" value={booking.code} />
                      <button
                        type="submit"
                        className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium transition-colors hover:bg-stone-100"
                      >
                        Check-in
                      </button>
                    </form>
                    <details className="relative">
                      <summary className="cursor-pointer list-none rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium transition-colors hover:bg-stone-100">
                        No show
                      </summary>
                      <form
                        action={markNoShow}
                        className="absolute right-0 z-10 mt-1 w-64 space-y-2 rounded-xl border border-stone-200 bg-white p-3 shadow-lg"
                      >
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <p className="text-xs text-stone-600">
                          Libera la habitación. Se puede deshacer mientras no se vuelva a vender.
                        </p>
                        <input
                          name="reason"
                          required
                          minLength={3}
                          maxLength={300}
                          aria-label="Motivo del no-show"
                          placeholder="Motivo (ej. no llegó ni avisó)"
                          className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-red-700 px-3 py-1 text-xs font-medium text-white hover:bg-red-600"
                        >
                          Confirmar no-show
                        </button>
                      </form>
                    </details>
                  </>
                )}
                {canOperate && booking.status === "no_show" && (
                  <details className="relative">
                    <summary className="cursor-pointer list-none rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium transition-colors hover:bg-stone-100">
                      Deshacer no-show
                    </summary>
                    <form
                      action={undoNoShow}
                      className="absolute right-0 z-10 mt-1 w-64 space-y-2 rounded-xl border border-stone-200 bg-white p-3 shadow-lg"
                    >
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <input
                        name="reason"
                        required
                        minLength={3}
                        maxLength={300}
                        aria-label="Motivo para deshacer el no-show"
                        placeholder="Motivo (ej. llegó tarde)"
                        className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs outline-none focus:border-stone-900"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-brand-800 px-3 py-1 text-xs font-medium text-white hover:bg-brand-700"
                      >
                        Volver a confirmada
                      </button>
                    </form>
                  </details>
                )}
                {canOperate &&
                  booking.status === "checked_out" &&
                  reviewUrl &&
                  !booking.guests?.do_not_contact &&
                  (booking.review_requested_at ? (
                    <Badge tone="success">
                      Reseña pedida{" "}
                      {new Date(booking.review_requested_at).toLocaleDateString("es-AR")}
                    </Badge>
                  ) : (
                    <form action={requestReview}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <button
                        type="submit"
                        className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium transition-colors hover:bg-stone-100"
                      >
                        Pedir reseña
                      </button>
                    </form>
                  ))}
                {canOperate && booking.status === "checked_in" && (
                  <form action={checkOutBooking}>
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <button
                      type="submit"
                      className="rounded-lg bg-brand-800 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-brand-700"
                    >
                      Check-out
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
