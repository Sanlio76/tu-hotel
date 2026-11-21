import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { qrDataURL } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { pesos } from "@/lib/website";

import { checkIn, checkOut, registerPayment } from "./actions";

export const instant = false;

const METHODS = [
  { value: "cash", label: "Efectivo" },
  { value: "debit", label: "Débito" },
  { value: "credit", label: "Crédito" },
  { value: "transfer", label: "Transferencia" },
  { value: "qr", label: "QR" },
  { value: "other", label: "Otro" },
];

type BookingRow = {
  id: string;
  code: string;
  check_in: string;
  check_out: string;
  status: string;
  total_cents: number;
  guests: { full_name: string } | null;
  booking_rooms: { rooms: { code: string } | null }[];
  payments: { amount_cents: number }[];
};

function balanceOf(booking: BookingRow): number {
  const paid = (booking.payments ?? []).reduce(
    (sum, p) => sum + p.amount_cents,
    0,
  );
  return booking.total_cents - paid;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export default async function ReceptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok } = await searchParams;

  const hotel = await requirePermission(hotelId, "reception", "view");
  const canOperate = can(hotel.permissions, "reception", "operate");
  const canPay = can(hotel.permissions, "payments", "create");

  const supabase = await createClient();
  const { data } = await supabase
    .from("bookings")
    .select(
      "id, code, check_in, check_out, status, total_cents, guests(full_name), booking_rooms(rooms(code)), payments(amount_cents)",
    )
    .eq("hotel_id", hotelId)
    .in("status", ["confirmed", "checked_in"])
    .order("check_in", { ascending: true });

  const bookings = (data ?? []) as unknown as BookingRow[];
  const today = todayISO();

  const arrivals = bookings.filter(
    (b) => b.status === "confirmed" && b.check_in === today,
  );
  const inHouse = bookings.filter((b) => b.status === "checked_in");

  const arrivalQRs = new Map<string, string>();
  await Promise.all(
    arrivals.map(async (booking) => {
      arrivalQRs.set(booking.id, await qrDataURL(booking.code));
    }),
  );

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
        <h1 className="text-2xl font-semibold tracking-tight">Recepción</h1>
        <p className="text-sm text-stone-600">
          Llegadas, salidas y huéspedes en casa.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}
      {ok && (
        <p className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800">
          {ok}
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase text-stone-500">
          Llegadas de hoy ({arrivals.length})
        </h2>
        {arrivals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay llegadas para hoy.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {arrivals.map((booking) => (
              <li key={booking.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-sm font-medium">{booking.code}</p>
                    <p className="text-sm font-medium">{booking.guests?.full_name ?? "—"}</p>
                    <p className="text-xs text-stone-500">
                      {booking.booking_rooms.map((line) => line.rooms?.code ?? "?").join(", ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="text-sm font-medium">{pesos(booking.total_cents)}</p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={arrivalQRs.get(booking.id)}
                      alt={`QR ${booking.code}`}
                      width={64}
                      height={64}
                      title="QR de check-in"
                    />
                  </div>
                </div>

                {canOperate && (
                  <form action={checkIn} className="mt-3 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="hotelId" value={hotelId} />
                    <input type="hidden" name="bookingId" value={booking.id} />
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
                            className="mt-1 w-28 rounded-lg border border-stone-300 px-2 py-1.5 text-sm outline-none focus:border-stone-900"
                          />
                        </label>
                        <select
                          name="method"
                          className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-stone-900"
                        >
                          {METHODS.map((m) => (
                            <option key={m.value} value={m.value}>{m.label}</option>
                          ))}
                        </select>
                      </>
                    )}
                    <button
                      type="submit"
                      className="rounded-lg bg-brand-800 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
                    >
                      Check-in
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase text-stone-500">
          En casa ({inHouse.length})
        </h2>
        {inHouse.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay huéspedes en casa.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
            {inHouse.map((booking) => {
              const balance = balanceOf(booking);
              return (
                <li key={booking.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-medium">{booking.code}</p>
                      <p className="text-sm font-medium">{booking.guests?.full_name ?? "—"}</p>
                      <p className="text-xs text-stone-500">
                        {booking.check_in} → {booking.check_out}
                        {booking.check_out === today ? " · sale hoy" : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium">{pesos(booking.total_cents)}</p>
                      <p className={`text-xs ${balance === 0 ? "text-emerald-700" : balance > 0 ? "text-amber-700" : "text-stone-500"}`}>
                        {balance === 0
                          ? "Pagado"
                          : balance > 0
                            ? `Pendiente: ${pesos(balance)}`
                            : `A favor: ${pesos(-balance)}`}
                      </p>
                    </div>
                  </div>

                  {canOperate && (
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      {canPay && balance > 0 && (
                        <form action={registerPayment} className="flex items-end gap-2">
                          <input type="hidden" name="hotelId" value={hotelId} />
                          <input type="hidden" name="bookingId" value={booking.id} />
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
                          <select name="method" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-stone-900">
                            {METHODS.map((m) => (
                              <option key={m.value} value={m.value}>{m.label}</option>
                            ))}
                          </select>
                          <button type="submit" className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-100">
                            Cobrar
                          </button>
                        </form>
                      )}
                      <form action={checkOut}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <button type="submit" className="rounded-lg bg-brand-800 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand-700">
                          Check-out
                        </button>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
