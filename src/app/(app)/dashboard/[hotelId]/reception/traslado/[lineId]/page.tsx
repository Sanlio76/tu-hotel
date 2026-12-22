import Link from "next/link";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { RoomNumber } from "@/components/ui/room-number";
import { requirePermission } from "@/lib/auth/session";
import { formatStayRange } from "@/lib/date-format";
import { titleCaseName } from "@/lib/format";
import { hotelToday } from "@/lib/hotel-today";
import { createClient } from "@/lib/supabase/server";

import { bricolage, inter } from "../../fonts";
import { TransferForm } from "./transfer-form";
import "../../reception-tokens.css";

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

/**
 * Traslado de huéspedes en casa por tramos (D-188): la presentación sigue
 * las láminas de la etapa 4 (tiles de libres, fecha y motivo); la acción
 * `transferGuests`, el cálculo de habitaciones libres y las validaciones
 * de la base no cambian.
 */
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

  const originCode = line.rooms?.code ?? "?";
  const guestName = titleCaseName(line.bookings.guests?.full_name) || "—";
  const stayMeta = `${formatStayRange(line.check_in, line.check_out)}`;
  const scopeClass = `${inter.variable} ${bricolage.variable} reception-scope -mx-4 -mt-8 space-y-4 px-4 pt-3 pb-28 sm:-mx-6 sm:px-6 sm:pb-10`;
  const cardClass =
    "rounded-[var(--rec-radius-card,18px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] p-4 shadow-sm";

  return (
    <div className={scopeClass}>
      <header className="flex items-center gap-3">
        <Link
          href={`/dashboard/${hotelId}/reception?tab=en-casa`}
          aria-label="Volver a Recepción"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--rec-radius-btn,12px)] border border-[var(--rec-line,#E4E4DF)] bg-[var(--rec-surface,#FFFFFF)] text-[var(--rec-ink,#1C2624)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 6-6 6 6 6" />
          </svg>
        </Link>
        <h1 className="rec-display min-w-0 flex-1 text-2xl font-extrabold text-[var(--rec-ink,#1C2624)]">
          <span className="hidden sm:inline">Recepción · </span>Cambiar de habitación
        </h1>
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {!movable ? (
        <>
          <section aria-label="Estadía actual" className={cardClass}>
            <div className="flex items-center gap-3">
              <RoomNumber label={originCode} />
              <div className="min-w-0">
                <p className="rec-display text-xl font-extrabold text-[var(--rec-ink,#1C2624)]">
                  {guestName}
                </p>
                <p className="text-[13px] text-[var(--rec-muted,#5C6663)]">
                  Habitación {originCode} · {stayMeta} · {line.bookings.code}
                </p>
              </div>
            </div>
          </section>
          <Alert tone="warning">Solo se trasladan reservas con huéspedes en casa que todavía tienen noches por delante.</Alert>
        </>
      ) : (
        <TransferForm
          hotelId={hotelId}
          lineId={line.id}
          ticketId={ticket}
          rooms={free.map((room) => ({
            id: room.id,
            code: room.code,
            category: room.category_id ? (categoryNameById.get(room.category_id) ?? "") : "",
          }))}
          fromDefault={fromDefault}
          maxFrom={maxFrom}
          initialReason={ticketDescription ? `Mantenimiento: ${ticketDescription}`.slice(0, 300) : ""}
          originCode={originCode}
          guestName={guestName}
          stayMeta={stayMeta}
          bookingCode={line.bookings.code}
        />
      )}
    </div>
  );
}
