import Link from "next/link";

import {
  checkIn,
  issueChargePin,
  whatsappStayPin,
  markAllGuestsArrived,
  markGuestArrival,
} from "@/app/(app)/dashboard/[hotelId]/reception/actions";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";

import { MobileScanner } from "./mobile-scanner";

type MobileBooking = {
  id: string;
  code: string;
  status: string;
  check_in: string;
  check_out: string;
  adults: number;
  children: number;
  guests: { full_name: string } | { full_name: string }[] | null;
  booking_rooms: Array<{ rooms: { code: string } | { code: string }[] | null }>;
  booking_guests: Array<{
    id: string;
    position: number;
    full_name: string;
    arrived_at: string | null;
  }>;
};

const SELECT =
  "id, code, status, check_in, check_out, adults, children, guests(full_name), booking_rooms(rooms(code)), booking_guests(id, position, full_name, arrived_at)";

function roomCodes(b: MobileBooking): string {
  const codes: string[] = [];
  for (const line of b.booking_rooms ?? []) {
    const room = Array.isArray(line.rooms) ? line.rooms[0] : line.rooms;
    if (room?.code) codes.push(room.code);
  }
  return codes.join(", ") || "—";
}

function guestName(b: MobileBooking): string {
  const g = Array.isArray(b.guests) ? b.guests[0] : b.guests;
  return g?.full_name ?? "—";
}

function surname(name: string): string {
  return name.trim().split(/\s+/).pop() ?? name;
}

function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return y && m && d ? `${d}/${m}/${y}` : isoDate;
}

/**
 * Recepción móvil: pantalla liviana para el celular del mostrador. Escanea el
 * pase del huésped (o busca por código), valida las llegadas y emite el PIN,
 * sin cargar el panel de escritorio.
 */
export default async function MobileReceptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string }>;
  searchParams: Promise<{ error?: string; ok?: string; code?: string; pin?: string; reissued?: string }>;
}) {
  const { hotelId } = await params;
  const { error, ok, code, pin, reissued } = await searchParams;

  const hotel = await requirePermission(hotelId, "reception", "view");
  const canOperate = can(hotel.permissions, "reception", "operate");

  const supabase = await createClient();
  const today = hotelToday(hotel.timezone);

  const { data: settingsRow } = await supabase
    .from("hotels")
    .select("settings")
    .eq("id", hotelId)
    .single();
  const chargeRequiresPin =
    ((settingsRow?.settings ?? {}) as { pos_charge_requires_pin?: boolean | null })
      .pos_charge_requires_pin ?? false;

  const { data: arrivalsData } = await supabase
    .from("bookings")
    .select(SELECT)
    .eq("hotel_id", hotelId)
    .eq("status", "confirmed")
    .eq("check_in", today)
    .order("code", { ascending: true });
  const arrivals = (arrivalsData ?? []) as unknown as MobileBooking[];

  let searched: MobileBooking | null = null;
  if (code?.trim()) {
    const { data } = await supabase
      .from("bookings")
      .select(SELECT)
      .eq("hotel_id", hotelId)
      .eq("code", code.trim())
      .maybeSingle();
    searched = (data ?? null) as unknown as MobileBooking | null;
  }

  const searchedGuests = [...(searched?.booking_guests ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const arrivedCount = searchedGuests.filter((g) => g.arrived_at).length;

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 px-4 py-6">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight text-stone-900">
          Recepción móvil
        </h1>
        <p className="text-sm text-stone-500">
          {hotel.hotelName} · Escaneá el pase y validá la llegada en segundos.
        </p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {ok && <Alert tone="ok">{ok}</Alert>}
      {reissued && canOperate && (
        <form action={whatsappStayPin}>
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="bookingId" value={reissued} />
          <button
            type="submit"
            className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 font-semibold text-stone-800"
          >
            Enviar enlace de «Mi estadía» por WhatsApp
          </button>
        </form>
      )}

      {pin && canOperate && (
        <section className="rounded-2xl border border-brand-200 bg-brand-50 p-5 text-center">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Código para cargos a la habitación
          </p>
          <p className="mt-2 font-mono text-4xl font-bold tracking-[0.3em]">{pin}</p>
          <p className="mt-2 text-sm text-stone-600">
            Entregalo al titular: se lo van a pedir para cargar consumos
            (también por teléfono).
          </p>
          <Link
            href={`/dashboard/${hotelId}/reception/movil${code ? `?code=${encodeURIComponent(code)}` : ""}`}
            className="mt-3 inline-block text-xs text-stone-500 underline"
          >
            Cerrar tarjeta
          </Link>
        </section>
      )}

      <MobileScanner hotelId={hotelId} />

      {code?.trim() && !searched && (
        <Alert tone="warning">
          No encontramos una reserva con el código «{code.trim()}» en este hotel.
        </Alert>
      )}

      {searched && (
        <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-lg font-bold">{searched.code}</p>
              <p className="text-sm text-stone-600">
                Hab. {roomCodes(searched)} · {guestName(searched)}
              </p>
              <p className="text-xs text-stone-500">
                {formatDate(searched.check_in)} → {formatDate(searched.check_out)} ·{" "}
                {searched.adults} adulta{searched.adults === 1 ? "" : "s"}
                {searched.children > 0
                  ? ` · ${searched.children} menor${searched.children === 1 ? "" : "es"}`
                  : ""}
              </p>
            </div>
            <Badge tone={searched.status === "checked_in" ? "success" : "info"}>
              {searched.status === "checked_in"
                ? "En casa"
                : searched.status === "confirmed"
                  ? "Por llegar"
                  : searched.status}
            </Badge>
          </div>

          {searchedGuests.length > 0 && (
            <p className="text-sm font-medium">
              {arrivedCount} de {searchedGuests.length} llegaron
            </p>
          )}

          {searched.status === "confirmed" && searchedGuests.length > 0 && (
            <>
              <ul className="space-y-2">
                {searchedGuests.map((guest) => (
                  <li
                    key={guest.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  >
                    <span className={guest.arrived_at ? "text-emerald-800" : ""}>
                      {guest.full_name}
                      {guest.arrived_at ? " ✓" : ""}
                    </span>
                    {canOperate && (
                      <form action={markGuestArrival}>
                        <input type="hidden" name="hotelId" value={hotelId} />
                        <input type="hidden" name="guestId" value={guest.id} />
                        <input type="hidden" name="bookingCode" value={searched.code} />
                        <input type="hidden" name="returnTo" value="movil" />
                        <input
                          type="hidden"
                          name="arrived"
                          value={guest.arrived_at ? "0" : "1"}
                        />
                        <button
                          type="submit"
                          className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 font-medium"
                        >
                          {guest.arrived_at ? "Desmarcar" : "Llegó"}
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
              {canOperate && arrivedCount < searchedGuests.length && (
                <form action={markAllGuestsArrived}>
                  <input type="hidden" name="hotelId" value={hotelId} />
                  <input type="hidden" name="bookingId" value={searched.id} />
                  <input type="hidden" name="bookingCode" value={searched.code} />
                  <input type="hidden" name="returnTo" value="movil" />
                  <button
                    type="submit"
                    className="min-h-14 w-full rounded-xl bg-brand-800 text-lg font-semibold text-white"
                  >
                    Llegaron todos ({searchedGuests.length - arrivedCount})
                  </button>
                </form>
              )}
            </>
          )}

          {searched.status === "confirmed" && searchedGuests.length === 0 && canOperate && (
            <form action={checkIn}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={searched.id} />
              <input type="hidden" name="bookingCode" value={searched.code} />
              <input type="hidden" name="returnTo" value="movil" />
              <button
                type="submit"
                className="min-h-14 w-full rounded-xl bg-brand-800 text-lg font-semibold text-white"
              >
                Hacer check-in
              </button>
            </form>
          )}

          {searched.status === "checked_in" && chargeRequiresPin && canOperate && (
            <form action={issueChargePin}>
              <input type="hidden" name="hotelId" value={hotelId} />
              <input type="hidden" name="bookingId" value={searched.id} />
              <input type="hidden" name="bookingCode" value={searched.code} />
              <input type="hidden" name="returnTo" value="movil" />
              <input
                name="reason"
                required
                minLength={3}
                maxLength={200}
                aria-label="Motivo de la reemisión"
                placeholder="Motivo (ej. perdió la tarjeta)"
                className="mb-2 min-h-12 w-full rounded-xl border border-stone-300 px-3 text-base outline-none focus:border-stone-900"
              />
              <button
                type="submit"
                className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 font-semibold text-stone-800"
              >
                Reemitir código de cargo
              </button>
            </form>
          )}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-stone-900">
          Llegadas de hoy ({arrivals.length})
        </h2>
        {arrivals.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-600">
            Todavía no hay llegadas para hoy. Escaneá el pase del huésped cuando llegue.
          </p>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white">
            {arrivals.map((b) => (
              <li key={b.id}>
                <Link
                  href={`/dashboard/${hotelId}/reception/movil?code=${encodeURIComponent(b.code)}`}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <span>
                    <span className="font-mono font-semibold">{b.code}</span>{" "}
                    <span className="text-stone-500">
                      Hab. {roomCodes(b)} · {surname(guestName(b))}
                    </span>
                  </span>
                  <span className="text-xs text-stone-500">
                    {(b.booking_guests ?? []).filter((g) => g.arrived_at).length}/
                    {(b.booking_guests ?? []).length} llegaron
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-center">
        <Link
          href={`/dashboard/${hotelId}/reception`}
          className="text-sm text-stone-500 underline"
        >
          Abrir la Recepción de escritorio
        </Link>
      </p>
    </div>
  );
}
