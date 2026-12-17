import Link from "next/link";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { SearchSelect } from "@/components/ui/search-select";
import { requirePermission } from "@/lib/auth/session";
import { formatStayRange } from "@/lib/date-format";
import { titleCaseName } from "@/lib/format";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";

import { transferGuests } from "./actions";

type Line = {
  id: string;
  booking_id: string;
  room_id: string;
  check_in: string;
  check_out: string;
  status: string;
  rooms: { code: string } | null;
  bookings: { code: string; status: string; guests: { full_name: string } | null } | null;
};

const fieldClass =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900";

/** Traslado de huéspedes en casa por tramos (D-188): elegir destino, desde cuándo y motivo. */
export default async function TransferPage({
  params,
  searchParams,
}: {
  params: Promise<{ hotelId: string; lineId: string }>;
  searchParams: Promise<{ ticket?: string; error?: string }>;
}) {
  const { hotelId, lineId } = await params;
  const { ticket, error } = await searchParams;
  const hotel = await requirePermission(hotelId, "reception", "operate");
  const today = hotelToday(hotel.timezone);

  const supabase = await createClient();
  const { data } = await supabase
    .from("booking_rooms")
    .select("id, booking_id, room_id, check_in, check_out, status, rooms(code), bookings(code, status, guests(full_name))")
    .eq("id", lineId)
    .eq("hotel_id", hotelId)
    .maybeSingle();
  const line = data as unknown as Line | null;
  if (!line || !line.bookings) notFound();

  const fromDefault = line.check_in > today ? line.check_in : today;
  const lastNight = new Date(`${line.check_out}T12:00:00Z`);
  lastNight.setUTCDate(lastNight.getUTCDate() - 1);
  const maxFrom = lastNight.toISOString().slice(0, 10);
  const movable = line.bookings.status === "checked_in" && line.status === "confirmed" && fromDefault < line.check_out;

  let ticketDescription = "";
  if (ticket) {
    const { data: t } = await supabase
      .from("maintenance_tickets")
      .select("description")
      .eq("id", ticket)
      .eq("hotel_id", hotelId)
      .maybeSingle();
    ticketDescription = t?.description ?? "";
  }

  // Habitaciones libres desde hoy hasta la salida de este tramo.
  const [{ data: rooms }, { data: categories }, { data: busy }, { data: blocks }] = await Promise.all([
    supabase
      .from("rooms")
      .select("id, code, category_id")
      .eq("hotel_id", hotelId)
      .eq("status", "active")
      .order("code"),
    supabase.from("room_categories").select("id, name").eq("hotel_id", hotelId).order("name"),
    supabase
      .from("booking_rooms")
      .select("room_id")
      .eq("hotel_id", hotelId)
      .in("status", ["pending", "confirmed"])
      .lt("check_in", line.check_out)
      .gt("check_out", fromDefault),
    supabase
      .from("room_blocks")
      .select("room_id")
      .eq("hotel_id", hotelId)
      .lt("check_in", line.check_out)
      .gt("check_out", fromDefault),
  ]);
  const hotelBlocked = (blocks ?? []).some((b) => b.room_id === null);
  const taken = new Set([...(busy ?? []).map((b) => b.room_id), ...(blocks ?? []).map((b) => b.room_id)]);
  const free = hotelBlocked ? [] : (rooms ?? []).filter((r) => r.id !== line.room_id && !taken.has(r.id));
  const categoryNameById = new Map(((categories ?? []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name]));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Trasladar huéspedes"
        description="Las noches ya cumplidas quedan en la habitación actual y las restantes pasan a la nueva. Se conservan la reserva, los cargos, el PIN y los huéspedes; el total no cambia."
        breadcrumb={
          <Link href={`/dashboard/${hotelId}/reception?tab=en-casa`} className="text-sm text-stone-600 underline">
            ← Recepción
          </Link>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}

      <section className="rounded-2xl border border-stone-200 bg-white shadow-sm p-5 text-sm">
        <p className="font-mono text-xs text-stone-500">{line.bookings.code}</p>
        <p className="font-medium">{titleCaseName(line.bookings.guests?.full_name) || "—"}</p>
        <p className="text-stone-600">
          Habitación <strong>{line.rooms?.code ?? "?"}</strong> · {formatStayRange(line.check_in, line.check_out)}
        </p>
      </section>

      {!movable ? (
        <Alert tone="warning">Solo se trasladan reservas con huéspedes en casa que todavía tienen noches por delante.</Alert>
      ) : (
        <form action={transferGuests} className="grid gap-4 rounded-2xl border border-stone-200 bg-white shadow-sm p-5">
          <input type="hidden" name="hotelId" value={hotelId} />
          <input type="hidden" name="lineId" value={line.id} />
          {ticket && <input type="hidden" name="ticketId" value={ticket} />}

          <label className="grid gap-1 text-sm">
            <span className="font-medium text-stone-700">Habitación destino</span>
            {free.length === 0 ? (
              <span className="text-red-800">No hay habitaciones libres hasta la salida de este tramo.</span>
            ) : (
              <SearchSelect
                name="newRoomId"
                placeholder="Elegí una habitación libre"
                aria-label="Habitación destino"
                options={free.map((room) => {
                  const categoryName = room.category_id ? categoryNameById.get(room.category_id) : undefined;
                  return {
                    value: room.id,
                    label: `Habitación ${room.code}`,
                    description: categoryName,
                    keywords: `${room.code} ${categoryName ?? ""}`,
                  };
                })}
              />
            )}
          </label>

          <label className="grid gap-1 text-sm">
            <span className="font-medium text-stone-700">Duermen en la nueva habitación desde la noche del</span>
            <input
              type="date"
              name="fromDate"
              required
              defaultValue={fromDefault}
              min={fromDefault}
              max={maxFrom}
              className={fieldClass}
            />
            <span className="text-xs text-stone-500">
              Libres calculadas desde {fromDefault}. Si elegís otra fecha, la base vuelve a controlar la disponibilidad.
            </span>
          </label>

          <label className="grid gap-1 text-sm">
            <span className="font-medium text-stone-700">Motivo</span>
            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={300}
              rows={2}
              defaultValue={ticketDescription ? `Mantenimiento: ${ticketDescription}`.slice(0, 300) : ""}
              className={fieldClass}
            />
          </label>

          <button
            type="submit"
            disabled={free.length === 0}
            className="justify-self-start rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            Trasladar
          </button>
        </form>
      )}
    </div>
  );
}
