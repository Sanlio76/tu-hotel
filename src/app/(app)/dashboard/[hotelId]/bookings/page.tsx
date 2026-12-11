import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

import {
  cancelBooking,
  checkInBooking,
  checkOutBooking,
  confirmBooking,
  markNoShow,
} from "./actions";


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
  code: string;
  check_in: string;
  check_out: string;
  origin: string;
  status: string;
  total_cents: number;
  guests: { full_name: string } | null;
  booking_rooms: { room_id: string; rooms: { code: string } | null }[];
};

function pesos(cents: number): string {
  return (cents / 100).toLocaleString("es-AR", {
    style: "currency",
    currency: "ARS",
  });
}

function nights(checkIn: string, checkOut: string): number {
  const a = new Date(checkIn);
  const b = new Date(checkOut);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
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
    .select("*, guests(full_name), booking_rooms(room_id, rooms(code))")
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: false });

  const bookings = (data ?? []) as unknown as BookingRow[];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <p className="text-sm text-stone-500">
          <Link href="/dashboard" className="hover:text-stone-900">
            Panel
          </Link>
          {" · "}
          <span className="text-stone-700">{hotel.hotelName}</span>
        </p>
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">Reservas</h1>
          <div className="flex items-center gap-2">
            <a
              href={`/api/ical?hotelId=${hotelId}`}
              className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium transition-colors hover:bg-stone-100"
            >
              Descargar iCal
            </a>
            {canCreate && (
              <Link
                href={`/dashboard/${hotelId}/bookings/new`}
                className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
              >
                Nueva reserva
              </Link>
            )}
          </div>
        </div>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      {bookings.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
          Todavía no hay reservas.
        </p>
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
          {bookings.map((booking) => (
            <li key={booking.id} id={`booking-${booking.code}`} className="scroll-mt-24 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-medium">{booking.code}</p>
                  <p className="mt-1 text-sm font-medium">
                    {booking.guests?.full_name ?? "—"}
                  </p>
                  <p className="text-sm text-stone-500">
                    {booking.check_in} → {booking.check_out} ·{" "}
                    {nights(booking.check_in, booking.check_out)} noches
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {booking.booking_rooms
                      .map((line) => line.rooms?.code ?? "?")
                      .join(", ")}
                  </p>
                </div>

                <div className="text-right">
                  <span className="inline-block rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700">
                    {STATUS_LABEL[booking.status] ?? booking.status}
                  </span>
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
