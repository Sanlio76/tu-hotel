import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { accountSummary } from "@/lib/booking-account";
import { formatStayRange } from "@/lib/date-format";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

import {
  cancelBooking,
  checkInBooking,
  checkOutBooking,
  confirmBooking,
  markNoShow,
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
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

export default async function BookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok } = await searchParams;

  const hotel = await requirePermission(hotelId, "bookings", "view");
  const canCreate = can(hotel.permissions, "bookings", "create");
  const canConfirm = can(hotel.permissions, "bookings", "edit");
  const canCancel = can(hotel.permissions, "bookings", "cancel");
  const canOperate = can(hotel.permissions, "reception", "operate");

  const supabase = await createClient();

  // Vence reservas pendientes vencidas antes de mostrar la lista
  // (respaldo bajo demanda; pg_cron lo automatiza cuando esté habilitado).
  await supabase.rpc("expire_pending_bookings_for_hotel", { p_hotel_id: hotelId });

  const { data } = await supabase
    .from("bookings")
    // Sin `*`: charge_pin_hash no es legible para authenticated (0072).
    .select(
      "id, guest_id, code, check_in, check_out, origin, status, total_cents, invoice_number, review_requested_at, guests(full_name, phone, do_not_contact), booking_rooms(room_id, rooms(code)), payments(amount_cents), booking_charges(id, description, amount_cents, source, pos_sale_id, voided_at)",
    )
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: false });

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
        breadcrumb={
          <>
            <Link href="/dashboard" className="hover:text-stone-900">
              Panel
            </Link>
            {" · "}
            <span className="text-stone-700">{hotel.hotelName}</span>
          </>
        }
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

      {bookings.length === 0 ? (
        <EmptyState
          title="Todavía no hay reservas"
          description="Creá la primera desde el botón de arriba."
          action={
            canCreate ? (
              <Button href={`/dashboard/${hotelId}/bookings/new`} size="sm">
                Nueva reserva
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {bookings.map((booking) => (
            <li key={booking.id} id={`booking-${booking.code}`} className="scroll-mt-24 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-medium">{booking.code}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium">
                    {booking.guests?.full_name ?? "—"}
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
                    <button
                      type="submit"
                      className="rounded-lg border border-red-300 px-3 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
                    >
                      Cancelar
                    </button>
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
                    <form action={markNoShow}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="bookingId" value={booking.id} />
                      <button
                        type="submit"
                        className="rounded-lg border border-stone-300 px-3 py-1 text-xs font-medium transition-colors hover:bg-stone-100"
                      >
                        No show
                      </button>
                    </form>
                  </>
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
