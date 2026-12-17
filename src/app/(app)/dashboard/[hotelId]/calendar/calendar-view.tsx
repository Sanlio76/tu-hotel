import Link from "next/link";

import { requirePermission } from "@/lib/auth/session";
import { hotelToday } from "@/lib/hotel-today";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { childEffects, type ChildAgeBand } from "@/lib/occupancy";
import { getRoomPrices, getWeekendConfig, type RoomPrice } from "@/lib/room-prices";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { SearchSelect } from "@/components/ui/search-select";
import { buttonClass } from "@/components/ui/button";

import { createBlock, deleteBlock } from "./actions";
import {
  BookingInteractionProvider,
  DraggableSegment,
  type DragLine,
} from "./booking-drag";
import { CalendarFilters } from "./calendar-filters";
import { CalendarDragProvider, FreeCellLink } from "./free-cell";
import { CalendarHover } from "./hover-wrap";
import { AutoRefresh } from "./auto-refresh";

const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function monthTitle(d: Date): string {
  const name = MONTHS[d.getMonth()];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${d.getFullYear()}`;
}
const RANGES = [7, 14, 30] as const;

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

function parseISO(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function isISODate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function normalizeForSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function monthStart(month: string | undefined, today: Date): Date {
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-").map(Number);
    if (m >= 1 && m <= 12) return new Date(y, m - 1, 1);
  }
  return new Date(today.getFullYear(), today.getMonth(), 1);
}

/** "11 dic – 24 dic 2026" (con año en ambos extremos si cambian de año). */
function formatRangeLabel(start: Date, end: Date): string {
  const fmt = (d: Date) =>
    `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
  return start.getFullYear() === end.getFullYear()
    ? `${fmt(start)} – ${fmt(end)} ${end.getFullYear()}`
    : `${fmt(start)} ${start.getFullYear()} – ${fmt(end)} ${end.getFullYear()}`;
}

function monthISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

type RoomRow = {
  id: string;
  code: string;
  status: string;
  sort_order: number;
  category_id: string | null;
  base_price_cents: number | null;
  extra_guest_cents: number | null;
  room_categories: {
    id: string;
    name: string;
    sort_order: number;
    base_price_cents: number;
    extra_guest_cents: number;
  } | null;
};

type BlockRow = {
  id: string;
  room_id: string | null;
  reason: string;
  check_in: string;
  check_out: string;
};

/** Reserva normalizada para pintar (con datos solo si hay bookings.view). */
type CalBooking = {
  lineId: string | null;
  roomId: string;
  checkIn: string;
  checkOut: string;
  status: string;
  code: string | null;
  guestName: string | null;
  bookingId: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendiente de pago",
  confirmed: "Confirmada",
  checked_in: "En casa",
};

function statusBarClass(status: string): string {
  // Confirmada celeste (sky) vs En casa verde esmeralda + ✓: se distinguen
  // por tono y luminosidad (contraste AA y apto para daltonismo).
  if (status === "checked_in") return "bg-emerald-700 text-white";
  if (status === "pending") return "text-amber-950";
  return "bg-sky-600 text-white";
}

const PENDING_PATTERN = {
  backgroundImage:
    "repeating-linear-gradient(45deg, #fde68a 0 6px, #f59e0b 6px 12px)",
} as const;

const BLOCK_PATTERN = {
  backgroundImage:
    "repeating-linear-gradient(45deg, #d6d3d1 0 5px, #a8a29e 5px 10px)",
} as const;

export type CalendarSearchParams = {
    error?: string;
    ok?: string;
    start?: string;
    days?: string;
    category?: string;
    view?: string;
    room?: string;
    month?: string;
    roomq?: string;
    available?: string;
};

/**
 * Calendario compartido por el panel y por la pestaña a pantalla completa
 * (D-200, H27). `full`: sin menú ni encabezado, más denso, con saltos rápidos y
 * refresco automático de datos; crear una reserva se abre en otra pestaña.
 */
export async function CalendarView({
  hotelId,
  searchParams,
  full = false,
}: {
  hotelId: string;
  searchParams: CalendarSearchParams;
  full?: boolean;
}) {
  const { error, ok, start, days, category, view, room, month, roomq, available } =
    searchParams;
  const basePath = full
    ? `/dashboard/${hotelId}/calendar/completo`
    : `/dashboard/${hotelId}/calendar`;

  const hotel = await requirePermission(hotelId, "rooms", "view", {
    screen: "calendar",
  });
  const canEdit = can(hotel.permissions, "rooms", "edit");
  const canViewBookings = can(hotel.permissions, "bookings", "view");
  const canCreateBooking = can(hotel.permissions, "bookings", "create");

  const todayIso = hotelToday(hotel.timezone);
  const today = parseISO(todayIso);
  const roomView = !full && view === "room";

  // Modo "Mes": del día 1 al último del mes; es el predeterminado al abrir.
  // En pantalla completa no hay modo Mes: los saltos mueven el inicio día a día.
  const isMonthMode = !full && !roomView && (days === "month" || (!days && !start));
  const monthBaseDate = (() => {
    const base = start && isISODate(start) ? parseISO(start) : today;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  })();
  const rangeDays = isMonthMode
    ? new Date(monthBaseDate.getFullYear(), monthBaseDate.getMonth() + 1, 0).getDate()
    : (RANGES as readonly number[]).includes(Number(days))
      ? Number(days)
      : full
        ? 30
        : 14;
  const startDate = isMonthMode
    ? monthBaseDate
    : start && isISODate(start)
      ? parseISO(start)
      : today;
  const generalEnd = addDays(startDate, rangeDays);

  const currentMonth = monthStart(month, today);
  const monthEnd = addMonths(currentMonth, 1);

  const visibleStart = roomView ? currentMonth : startDate;
  const visibleEnd = roomView ? monthEnd : generalEnd;

  const supabase = await createClient();

  const { data: roomsData } = await supabase
    .from("rooms")
    .select(
      "id, code, status, sort_order, category_id, base_price_cents, extra_guest_cents, room_categories(id, name, sort_order, base_price_cents, extra_guest_cents)",
    )
    .eq("hotel_id", hotelId)
    .eq("status", "active")
    .order("sort_order", { ascending: true });

  const rooms = (roomsData ?? []) as unknown as RoomRow[];

  // Agrupar por categoría (orden de la categoría, luego de la habitación).
  const sortedRooms = [...rooms].sort(
    (a, b) =>
      (a.room_categories?.sort_order ?? 999) - (b.room_categories?.sort_order ?? 999) ||
      (a.room_categories?.name ?? "").localeCompare(b.room_categories?.name ?? "") ||
      a.sort_order - b.sort_order ||
      a.code.localeCompare(b.code),
  );

  const categories = Array.from(
    new Map(
      sortedRooms
        .filter((r) => r.room_categories)
        .map((r) => [r.room_categories!.id, r.room_categories!.name]),
    ).entries(),
  ).map(([id, name]) => ({ id, name }));

  const selectedCategory =
    category && categories.some((c) => c.id === category) ? category : "";
  const visibleRooms = selectedCategory
    ? sortedRooms.filter((r) => r.category_id === selectedCategory)
    : sortedRooms;

  const selectedRoomId =
    room && rooms.some((r) => r.id === room)
      ? room
      : (visibleRooms[0]?.id ?? rooms[0]?.id ?? null);

  const { data: blocksData } = await supabase
    .from("room_blocks")
    .select("id, room_id, reason, check_in, check_out")
    .eq("hotel_id", hotelId)
    .lt("check_in", toISO(visibleEnd))
    .gt("check_out", toISO(visibleStart))
    .order("check_in", { ascending: true });

  const blocks = (blocksData ?? []) as unknown as BlockRow[];

  // Reservas: con bookings.view van con código/huésped; sin ese permiso, solo
  // ocupación (room_occupancy no expone datos del huésped).
  let bookings: CalBooking[] = [];
  let dragExtras = new Map<
    string,
    {
      origin: string;
      adults: number;
      pricedByGuests: boolean;
      childAges: number[];
      totalCents: number;
      depositCents: number | null;
      paymentsCents: number;
      chargesCents: number;
      linePriceCents: number;
    }
  >();
  if (canViewBookings) {
    const { data } = await supabase
      .from("booking_rooms")
      .select(
        "id, room_id, check_in, check_out, status, price_cents, bookings(id, code, status, origin, adults, children_ages, priced_by_guests, total_cents, deposit_cents, guests(full_name), payments(amount_cents), booking_charges(amount_cents, voided_at))",
      )
      .eq("hotel_id", hotelId)
      .in("status", ["pending", "confirmed"])
      .lt("check_in", toISO(visibleEnd))
      .gt("check_out", toISO(visibleStart))
      .order("check_in", { ascending: true });

    type BookingLine = {
      id: string;
      room_id: string;
      check_in: string;
      check_out: string;
      status: string;
      price_cents: number;
      bookings: {
        id: string;
        code: string;
        status: string;
        origin: string;
        adults: number;
        children_ages: number[] | null;
        priced_by_guests: boolean;
        total_cents: number;
        deposit_cents: number | null;
        guests: { full_name: string } | null;
        payments: Array<{ amount_cents: number }> | null;
        booking_charges: Array<{ amount_cents: number; voided_at: string | null }> | null;
      } | null;
    };
    bookings = ((data ?? []) as unknown as BookingLine[])
      .filter((line) => line.bookings)
      .map((line) => ({
        lineId: line.id,
        roomId: line.room_id,
        checkIn: line.check_in,
        checkOut: line.check_out,
        status: line.bookings!.status,
        code: line.bookings!.code,
        guestName: line.bookings!.guests?.full_name ?? null,
        bookingId: line.bookings!.id,
      }));
    dragExtras = new Map(
      ((data ?? []) as unknown as BookingLine[])
        .filter((line) => line.bookings)
        .map((line) => [
          line.id,
          {
            origin: line.bookings!.origin,
            adults: line.bookings!.adults,
            pricedByGuests: line.bookings!.priced_by_guests,
            childAges: line.bookings!.children_ages ?? [],
            totalCents: line.bookings!.total_cents,
            depositCents: line.bookings!.deposit_cents,
            paymentsCents: (line.bookings!.payments ?? []).reduce(
              (acc, p) => acc + p.amount_cents,
              0,
            ),
            chargesCents: (line.bookings!.booking_charges ?? [])
              .filter((c) => !c.voided_at)
              .reduce((acc, c) => acc + c.amount_cents, 0),
            linePriceCents: line.price_cents,
          },
        ]),
    );
  } else {
    const { data } = await supabase.rpc("room_occupancy", {
      p_hotel_id: hotelId,
      p_from: toISO(visibleStart),
      p_to: toISO(visibleEnd),
    });
    type Occupancy = {
      room_id: string;
      check_in: string;
      check_out: string;
      status: string;
    };
    bookings = ((data ?? []) as Occupancy[]).map((row) => ({
      lineId: null,
      roomId: row.room_id,
      checkIn: row.check_in,
      checkOut: row.check_out,
      status: row.status,
      code: null,
      guestName: null,
      bookingId: null,
    }));
  }

  const dayStrings = Array.from({ length: rangeDays }, (_, i) =>
    toISO(addDays(startDate, i)),
  );

  const canUpdateBooking = can(hotel.permissions, "bookings", "edit");
  const canCancelBooking = can(hotel.permissions, "bookings", "cancel");
  const canOperateReception = can(hotel.permissions, "reception", "operate");
  // Menores por edad (Paquete 23): mismo efecto en el precio que en la base.
  const { data: childBandData } = canUpdateBooking
    ? await supabase
        .from("child_age_bands")
        .select("min_age, max_age, charge, night_cents")
        .eq("hotel_id", hotelId)
        .is("archived_at", null)
    : { data: [] };
  const childBands = (childBandData ?? []) as ChildAgeBand[];
  const childPricing = (ages: number[]) => {
    const effect = childEffects(childBands, ages);
    return "error" in effect
      ? { childAsAdult: 0, childFixedCents: 0 }
      : { childAsAdult: effect.asAdult, childFixedCents: effect.fixedCents };
  };
  const dragLines: DragLine[] = bookings.flatMap((b) => {
    if (!b.lineId || !b.bookingId) return [];
    const extra = dragExtras.get(b.lineId);
    if (!extra) return [];
    return [
      {
        lineId: b.lineId,
        bookingId: b.bookingId,
        code: b.code ?? "—",
        guestName: b.guestName,
        roomId: b.roomId,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        status: b.status,
        origin: extra.origin,
        adults: extra.adults,
        pricedByGuests: extra.pricedByGuests,
        ...childPricing(extra.childAges),
        linePriceCents: extra.linePriceCents,
        totalCents: extra.totalCents,
        depositCents: extra.depositCents,
        paymentsCents: extra.paymentsCents,
        chargesCents: extra.chargesCents,
      },
    ];
  });
  const dragLineById = new Map(dragLines.map((l) => [l.lineId, l]));
  // Vista previa del precio al mover: el mismo cálculo que la base (D-199).
  const roomPrices = canUpdateBooking
    ? await getRoomPrices(supabase, hotelId)
    : new Map<string, RoomPrice>();
  // Extras por tarifa (0137) para la vista previa del arrastre. Si el rol no
  // puede leer rate_extras (RLS rates.view), la vista previa queda sin extras
  // pero el precio cobrado (base) no cambia.
  const extrasByRate = new Map<string, { perStayCents: number; perNightCents: number }>();
  if (canUpdateBooking) {
    const { data: extraRows } = await supabase
      .from("rate_extras")
      .select("rate_id, amount_cents, mode")
      .eq("hotel_id", hotelId)
      .is("archived_at", null);
    for (const e of (extraRows ?? []) as Array<{ rate_id: string; amount_cents: number; mode: string }>) {
      const agg = extrasByRate.get(e.rate_id) ?? { perStayCents: 0, perNightCents: 0 };
      if (e.mode === "per_stay") agg.perStayCents += e.amount_cents;
      else agg.perNightCents += e.amount_cents;
      extrasByRate.set(e.rate_id, agg);
    }
  }
  const dragRooms = rooms.map((r) => {
    const price = roomPrices.get(r.id);
    const extras =
      price?.rate_id && r.base_price_cents === null ? extrasByRate.get(price.rate_id) : undefined;
    return {
      id: r.id,
      code: r.code,
      categoryName: r.room_categories?.name ?? "Sin tipo",
      effectiveBase: price?.night_cents ?? 0,
      effectiveExtra: price?.extra_guest_cents ?? 0,
      weekendBase: price?.weekend_night_cents ?? 0,
      weekendExtra: price?.weekend_extra_cents ?? 0,
      occupancy: price?.occupancy ?? null,
      extrasPerStayCents: extras?.perStayCents ?? 0,
      extrasPerNightCents: extras?.perNightCents ?? 0,
    };
  });
  const weekendConfig = await getWeekendConfig(supabase, hotelId);

  const hotelBlockedDay = (day: string) =>
    blocks.some(
      (b) => b.room_id == null && day >= b.check_in && day < b.check_out,
    );
  const roomBlockOn = (roomId: string, day: string) =>
    blocks.find(
      (b) => b.room_id === roomId && day >= b.check_in && day < b.check_out,
    );
  const bookingOn = (roomId: string, day: string) =>
    bookings.find(
      (b) => b.roomId === roomId && day >= b.checkIn && day < b.checkOut,
    );

  // Filtros de la grilla general: texto (código/categoría/huésped) y solo disponibles.
  const guestNamesByRoom = new Map<string, string>();
  for (const b of bookings) {
    if (!b.guestName) continue;
    const prev = guestNamesByRoom.get(b.roomId);
    guestNamesByRoom.set(b.roomId, prev ? `${prev} ${b.guestName}` : b.guestName);
  }
  const roomQuery = normalizeForSearch(roomq ?? "");
  const displayRooms = visibleRooms.filter((r) => {
    if (roomQuery) {
      const haystack = normalizeForSearch(
        `${r.code} ${r.room_categories?.name ?? ""} ${guestNamesByRoom.get(r.id) ?? ""}`,
      );
      if (!haystack.includes(roomQuery)) return false;
    }
    if (available === "1") {
      const startIso = toISO(visibleStart);
      const endIso = toISO(visibleEnd);
      const hasBooking = bookings.some(
        (b) => b.roomId === r.id && b.checkIn < endIso && b.checkOut > startIso,
      );
      const hasBlock = blocks.some(
        (b) =>
          (b.room_id === r.id || b.room_id === null) &&
          b.check_in < endIso &&
          b.check_out > startIso,
      );
      if (hasBooking || hasBlock) return false;
    }
    return true;
  });

  function bookingTitle(b: CalBooking): string {
    const who = b.code ? `${b.code} · ${b.guestName ?? "—"}` : "Ocupada";
    return `${who} · ${b.checkIn} → ${b.checkOut} · ${STATUS_LABEL[b.status] ?? b.status}`;
  }

  function segmentLabel(b: CalBooking): string {
    return b.guestName ?? b.code ?? "Ocupada";
  }

  function bookingSegment(
    b: CalBooking,
    day: string,
    index: number,
    total: number,
    compact: boolean,
  ) {
    const isFirstVisible = index === 0 || day === b.checkIn;
    const nextDay = toISO(addDays(parseISO(day), 1));
    const isLastVisible = index === total - 1 || b.checkOut === nextDay;
    const startsMidCell = day === b.checkIn && index > 0;
    const className = `flex h-6 items-center overflow-hidden px-1 text-[11px] font-medium ${
      isFirstVisible ? "rounded-l-md" : ""
    } ${isLastVisible ? "rounded-r-md" : ""} ${startsMidCell ? "ml-[50%]" : ""} ${statusBarClass(b.status)}`;
    const style = b.status === "pending" ? PENDING_PATTERN : undefined;
    const label = isFirstVisible ? (
      <span className="truncate">
        {b.status === "checked_in" ? "✓ " : ""}
        {segmentLabel(b)}
      </span>
    ) : null;

    const dragLine = b.lineId ? dragLineById.get(b.lineId) : undefined;
    if (dragLine) {
      return (
        <DraggableSegment
          line={dragLine}
          href={
            canViewBookings && b.bookingId
              ? `/dashboard/${hotelId}/bookings/cuenta/${b.bookingId}`
              : undefined
          }
          title={bookingTitle(b)}
          className={`${className} ${compact ? "" : "hover:opacity-90"}`}
          style={style}
          canResizeLeft={day === b.checkIn}
          canResizeRight={b.checkOut === nextDay}
          interactive
        >
          {label}
        </DraggableSegment>
      );
    }
    if (canViewBookings && b.code) {
      return (
        <Link
          href={
            b.bookingId
              ? `/dashboard/${hotelId}/bookings/cuenta/${b.bookingId}`
              : `/dashboard/${hotelId}/bookings#booking-${b.code}`
          }
          title={bookingTitle(b)}
          className={`${className} ${compact ? "" : "hover:opacity-90"}`}
          style={style}
        >
          {label}
        </Link>
      );
    }
    return (
      <div title={bookingTitle(b)} className={className} style={style}>
        {label}
      </div>
    );
  }

  const prevGeneral = toISO(addDays(startDate, -rangeDays));
  const nextGeneral = toISO(addDays(startDate, rangeDays));
  const prevMonth = monthISO(addMonths(currentMonth, -1));
  const nextMonth = monthISO(addMonths(currentMonth, 1));

  const generalHref = (extra: Record<string, string>) => {
    const qs = new URLSearchParams({
      view: "general",
      start: toISO(startDate),
      days: isMonthMode ? "month" : String(rangeDays),
      ...(selectedCategory ? { category: selectedCategory } : {}),
      ...extra,
    });
    return `${basePath}?${qs.toString()}`;
  };

  // Celdas del mes (lunes primero) para la vista por habitación.
  const monthDays: Date[] = [];
  {
    const first = currentMonth;
    const offset = (first.getDay() + 6) % 7;
    for (let i = offset - 1; i >= 0; i--) monthDays.push(addDays(first, -i - 1));
    const daysInMonth = addMonths(first, 1);
    for (let d = new Date(first); d < daysInMonth; d = addDays(d, 1)) {
      monthDays.push(new Date(d));
    }
    while (monthDays.length % 7 !== 0) {
      monthDays.push(addDays(monthDays[monthDays.length - 1], 1));
    }
  }
  const selectedRoomBookings = selectedRoomId
    ? bookings.filter((b) => b.roomId === selectedRoomId)
    : [];
  const selectedRoomBlocks = selectedRoomId
    ? blocks.filter((b) => b.room_id === null || b.room_id === selectedRoomId)
    : [];

  return (
    <CalendarDragProvider hotelId={hotelId} newTab={full}>
    <BookingInteractionProvider
      hotelId={hotelId}
      lines={dragLines}
      rooms={dragRooms}
      blocks={blocks.map((b) => ({ roomId: b.room_id, checkIn: b.check_in, checkOut: b.check_out }))}
      weekend={weekendConfig}
      canUpdate={canUpdateBooking}
      canOperate={canOperateReception}
      canCancel={canCancelBooking}
    >
    <div className={full ? "space-y-2 p-3" : "space-y-8"}>
      {full ? (
        <header className="flex flex-wrap items-center gap-2 text-sm">
          <h1 className="mr-1 font-brand text-lg font-bold tracking-tight text-[#1C2624]">
            Calendario · {formatRangeLabel(startDate, addDays(startDate, rangeDays - 1))}
          </h1>
          <nav aria-label="Saltos rápidos" className="flex flex-wrap items-center gap-1">
            {[-14, -7, -1].map((n) => (
              <Link
                key={n}
                href={generalHref({ start: toISO(addDays(startDate, n)) })}
                aria-label={`${-n} ${n === -1 ? "día" : "días"} antes`}
                className="rounded-md border border-stone-300 bg-white px-2 py-1 hover:bg-stone-100"
              >
                −{-n}
              </Link>
            ))}
            <Link
              href={generalHref({ start: todayIso })}
              className="rounded-md bg-brand-800 px-2.5 py-1 font-medium text-white hover:bg-brand-700"
            >
              Hoy
            </Link>
            {[1, 7, 14].map((n) => (
              <Link
                key={n}
                href={generalHref({ start: toISO(addDays(startDate, n)) })}
                aria-label={`${n} ${n === 1 ? "día" : "días"} después`}
                className="rounded-md border border-stone-300 bg-white px-2 py-1 hover:bg-stone-100"
              >
                +{n}
              </Link>
            ))}
          </nav>
          <form method="get" action={basePath} className="flex items-center gap-1">
            <input type="hidden" name="days" value={String(rangeDays)} />
            {selectedCategory && (
              <input type="hidden" name="category" value={selectedCategory} />
            )}
            <label htmlFor="cal-goto" className="text-stone-600">
              Ir a fecha
            </label>
            <input
              id="cal-goto"
              name="start"
              type="date"
              required
              defaultValue={toISO(startDate)}
              className="rounded-md border border-stone-300 px-2 py-1"
            />
            <button
              type="submit"
              className="rounded-md border border-stone-300 bg-white px-2 py-1 hover:bg-stone-100"
            >
              Ir
            </button>
          </form>
          <div className="flex overflow-hidden rounded-md border border-stone-300" aria-label="Días visibles">
            {RANGES.map((r) => (
              <Link
                key={r}
                href={generalHref({ days: String(r) })}
                aria-current={r === rangeDays ? "true" : undefined}
                className={`px-2 py-1 ${r === rangeDays ? "bg-brand-800 text-white" : "bg-white hover:bg-stone-100"}`}
              >
                {r} días
              </Link>
            ))}
          </div>
          <AutoRefresh />
          <Link
            href={`/dashboard/${hotelId}/calendar`}
            className="ml-auto text-stone-600 hover:underline"
          >
            Volver al panel
          </Link>
        </header>
      ) : (
      <PageHeader
        title="Calendario"
        description={`Disponibilidad por habitación y bloqueos.${
          canCreateBooking
            ? " Tocá una celda libre (o arrastrá sobre varias de una misma habitación) para crear la reserva con esas fechas."
            : ""
        }`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/${hotelId}/calendar/completo`}
            target="_blank"
            rel="noopener"
            className={buttonClass("secondary", "md")}
          >
            Abrir en pestaña nueva
          </Link>
          {canEdit ? (
            <details className="relative">
              <summary
                className={`cursor-pointer list-none ${buttonClass("primary", "md")} [&::-webkit-details-marker]:hidden`}
              >
                Nuevo bloqueo
              </summary>
              <form
                action={createBlock}
                className="absolute right-0 top-full z-30 mt-2 grid w-[min(760px,92vw)] gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-xl sm:grid-cols-5"
              >
                <input type="hidden" name="hotelId" value={hotelId} />
                <SearchSelect
                  name="roomId"
                  placeholder="Todo el hotel"
                  emptyLabel="Todo el hotel"
                  allowEmpty
                  aria-label="Habitación del bloqueo"
                  options={rooms.map((room) => ({
                    value: room.id,
                    label: `Habitación ${room.code}`,
                    description: room.room_categories?.name ?? undefined,
                    keywords: `${room.code} ${room.room_categories?.name ?? ""}`,
                  }))}
                />
                <input
                  name="reason"
                  placeholder="Motivo (ej. mantenimiento)"
                  required
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
                <input
                  name="checkIn"
                  type="date"
                  required
                  defaultValue={todayIso}
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
                <input
                  name="checkOut"
                  type="date"
                  required
                  defaultValue={toISO(addDays(today, 1))}
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm transition-colors outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
                >
                  Bloquear
                </button>
              </form>
            </details>
          ) : null}
          </div>
        }
      />
      )}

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

      {/* Pestañas de vista */}
      {!full && (
      <Tabs
        activeId={roomView ? "room" : "general"}
        tabs={[
          {
            id: "general",
            label: "Todas las habitaciones",
            href: generalHref(
              roomView ? { days: "month", start: monthISO(currentMonth) } : {},
            ),
          },
          {
            id: "room",
            label: "Una habitación",
            href: `/dashboard/${hotelId}/calendar?view=room${selectedRoomId ? `&room=${selectedRoomId}` : ""}&month=${monthISO(currentMonth)}`,
          },
        ]}
      />
      )}

      {/* ===== Vista general (timeline) ===== */}
      <section
        className={full ? "space-y-2" : roomView ? "hidden" : "hidden space-y-3 sm:block"}
      >
        <div className={full ? "hidden" : "flex flex-wrap items-center justify-between gap-3"}>
          <h2 className="text-base font-semibold text-stone-900">
            {isMonthMode
              ? monthTitle(startDate)
              : formatRangeLabel(startDate, addDays(startDate, rangeDays - 1))}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <div className="flex overflow-hidden rounded-lg border border-stone-300">
              {RANGES.map((r) => (
                <Link
                  key={r}
                  href={generalHref({ days: String(r) })}
                  className={`px-2.5 py-1.5 ${
                    !isMonthMode && r === rangeDays
                      ? "bg-brand-800 text-white"
                      : "bg-white hover:bg-stone-100"
                  }`}
                >
                  {r} días
                </Link>
              ))}
              <Link
                href={generalHref({ days: "month", start: toISO(monthBaseDate) })}
                className={`px-2.5 py-1.5 ${
                  isMonthMode ? "bg-brand-800 text-white" : "bg-white hover:bg-stone-100"
                }`}
              >
                Mes
              </Link>
            </div>
            <Link
              href={
                isMonthMode
                  ? generalHref({ start: toISO(addMonths(monthBaseDate, -1)) })
                  : generalHref({ start: prevGeneral })
              }
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              {isMonthMode ? "Mes anterior" : "Anterior"}
            </Link>
            <Link
              href={generalHref({ start: todayIso })}
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              Hoy
            </Link>
            <Link
              href={
                isMonthMode
                  ? generalHref({ start: toISO(addMonths(monthBaseDate, 1)) })
                  : generalHref({ start: nextGeneral })
              }
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              {isMonthMode ? "Mes siguiente" : "Siguiente"}
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <CalendarFilters
            basePath={basePath}
            start={toISO(startDate)}
            days={isMonthMode ? "month" : rangeDays}
            categories={categories}
            initialCategory={selectedCategory}
            initialRoomq={roomq ?? ""}
            initialAvailable={available === "1"}
          />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-3 w-4 rounded bg-sky-600" /> Confirmada
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block h-3 w-4 rounded"
                style={PENDING_PATTERN}
              />{" "}
              Pendiente de pago
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-3 w-4 rounded bg-emerald-700" /> ✓ En casa
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-3 w-4 rounded" style={BLOCK_PATTERN} />{" "}
              Bloqueo
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-3 w-4 rounded bg-stone-200 ring-1 ring-stone-300" />{" "}
              Bloqueo de hotel
            </span>
          </p>
        </div>

        {displayRooms.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            {roomq || available === "1"
              ? "Ninguna habitación coincide con el filtro en este rango."
              : "No hay habitaciones activas. Creá una desde "}
            <Link
              href={`/dashboard/${hotelId}/rooms`}
              className="text-accent-700 hover:underline"
            >
              Habitaciones
            </Link>
            .
          </p>
        ) : (
          <CalendarHover>
            <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-20 min-w-36 border-b border-r border-stone-200 bg-brand-50 px-4 py-2 text-left font-medium text-stone-600">
                    Habitación
                  </th>
                  {dayStrings.map((day, i) => {
                    const d = parseISO(day);
                    const weekend = d.getDay() === 0 || d.getDay() === 6;
                    return (
                      <th
                        key={day}
                        data-col={i + 1}
                        className={`sticky top-0 z-10 border-b border-stone-200 px-1 ${full ? "py-1 text-xs" : "py-2"} text-center font-medium ${isMonthMode || full ? "min-w-8" : "min-w-20"} ${d.getDay() === 1 && i > 0 ? "border-l-2 border-l-stone-300" : ""} ${
                          day === todayIso
                            ? "bg-brand-100 text-brand-900"
                            : weekend
                              ? "bg-stone-100 text-stone-500"
                              : "bg-brand-50 text-stone-500"
                        }`}
                      >
                        <div className="text-xs">{WEEKDAYS[d.getDay()].charAt(0).toUpperCase()}</div>
                        <div>{d.getDate()}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {displayRooms.map((room, roomIndex) => {
                  const showCategoryHeader =
                    roomIndex === 0 ||
                    displayRooms[roomIndex - 1].category_id !== room.category_id;
                  return [
                    showCategoryHeader && room.room_categories ? (
                      <tr key={`cat-${room.category_id}`}>
                        <td
                          colSpan={rangeDays + 1}
                          className="sticky left-0 border-b border-stone-100 bg-stone-50 px-4 py-1 text-xs font-semibold uppercase tracking-wide text-stone-500"
                        >
                          {room.room_categories.name}
                        </td>
                      </tr>
                    ) : null,
                    <tr
                      key={room.id}
                      className={`cal-row border-b border-stone-100 ${roomIndex % 2 === 1 ? "bg-stone-50/60" : ""}`}
                    >
                      <td
                        className={`sticky left-0 z-[5] border-r border-stone-100 bg-white font-medium ${full ? "px-2 py-0.5 text-xs" : "px-4 py-2"}`}
                      >
                        {room.code}
                      </td>
                      {dayStrings.map((day, i) => {
                        const d = parseISO(day);
                        const weekend = d.getDay() === 0 || d.getDay() === 6;
                        const booking = bookingOn(room.id, day);
                        const block = roomBlockOn(room.id, day);
                        const ending = bookings.find(
                          (b) => b.roomId === room.id && b.checkOut === day && b.checkIn < day,
                        );
                        return (
                          <td
                            key={day}
                            data-col={i + 1}
                            data-room-id={room.id}
                            data-day={day}
                            className={`border-b border-stone-100 px-0 ${full ? "py-0.5" : "py-1.5"} ${d.getDay() === 1 && i > 0 ? "border-l-2 border-l-stone-300" : ""} ${
                              hotelBlockedDay(day)
                                ? "bg-stone-200/60"
                                : weekend
                                  ? "bg-stone-50"
                                  : ""
                            }`}
                          >
                            {booking ? (
                              bookingSegment(booking, day, i, rangeDays, false)
                            ) : block ? (
                              <a
                                href="#bloqueos"
                                title={`Bloqueo: ${block.reason} · ${block.check_in} → ${block.check_out}`}
                                className="block h-6 w-full"
                                style={BLOCK_PATTERN}
                              />
                            ) : ending ? (
                              <div
                                title={bookingTitle(ending)}
                                className={`h-6 w-1/2 ${statusBarClass(ending.status)}`}
                                style={ending.status === "pending" ? PENDING_PATTERN : undefined}
                              />
                            ) : canCreateBooking ? (
                              <FreeCellLink
                                hotelId={hotelId}
                                roomId={room.id}
                                day={day}
                                newTab={full}
                                className="block h-6 w-full hover:bg-brand-100"
                              />
                            ) : (
                              <div className="h-6 w-full" />
                            )}
                          </td>
                        );
                      })}
                    </tr>,
                  ];
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td className="sticky left-0 z-[5] border-r border-t border-stone-200 bg-brand-50 px-4 py-1.5 text-xs font-medium text-stone-600">
                    Ocupadas
                  </td>
                  {dayStrings.map((day, i) => {
                    const count = new Set(
                      bookings
                        .filter((b) => day >= b.checkIn && day < b.checkOut)
                        .map((b) => b.roomId),
                    ).size;
                    return (
                      <td
                        key={day}
                        data-col={i + 1}
                        className="border-t border-stone-200 bg-brand-50/60 px-2 py-1.5 text-center text-xs text-stone-600"
                      >
                        {count > 0 ? count : ""}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </CalendarHover>
        )}

        {!full && (
        <section id="bloqueos" className="scroll-mt-24 space-y-3">
          <h2 className="text-base font-semibold text-stone-900">
            Bloqueos activos ({blocks.length})
          </h2>
          {blocks.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
              No hay bloqueos en este período.
            </p>
          ) : (
            <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              {blocks.map((block) => (
                <li
                  key={block.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                >
                  <div>
                    <p className="font-medium">
                      {block.room_id == null
                        ? "Todo el hotel"
                        : `Habitación ${
                            rooms.find((r) => r.id === block.room_id)?.code ?? "?"
                          }`}
                    </p>
                    <p className="text-sm text-stone-500">
                      {block.reason} · {block.check_in} → {block.check_out}
                    </p>
                  </div>
                  {canEdit && (
                    <form action={deleteBlock}>
                      <input type="hidden" name="hotelId" value={hotelId} />
                      <input type="hidden" name="blockId" value={block.id} />
                      <ConfirmSubmit
                        look="button"
                        label="Eliminar bloqueo"
                        question={`¿Eliminar el bloqueo «${block.reason}» (${block.check_in} → ${block.check_out})? Las fechas vuelven a quedar libres.`}
                        confirmLabel="Sí, eliminar"
                      />
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        )}
      </section>

      {/* ===== Vista por habitación ===== */}
      <section
        className={full ? "hidden" : roomView ? "space-y-4" : "space-y-4 sm:hidden"}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-stone-900">
            {monthTitle(currentMonth)}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href={`/dashboard/${hotelId}/calendar?view=room&month=${prevMonth}${selectedRoomId ? `&room=${selectedRoomId}` : ""}`}
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              Anterior
            </Link>
            <Link
              href={`/dashboard/${hotelId}/calendar?view=room${selectedRoomId ? `&room=${selectedRoomId}` : ""}`}
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              Este mes
            </Link>
            <Link
              href={`/dashboard/${hotelId}/calendar?view=room&month=${nextMonth}${selectedRoomId ? `&room=${selectedRoomId}` : ""}`}
              className="rounded-lg border border-stone-300 px-3 py-1.5 transition-colors hover:bg-stone-100"
            >
              Siguiente
            </Link>
          </div>
        </div>

        <form method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="view" value="room" />
          <input type="hidden" name="month" value={monthISO(currentMonth)} />
          <div className="min-w-56 flex-1 sm:max-w-xs">
            <SearchSelect
              name="room"
              label="Habitación"
              aria-label="Buscar habitación del calendario"
              placeholder="Escribí el código (ej. 47)…"
              defaultValue={selectedRoomId ?? ""}
              options={rooms.map((r) => ({
                value: r.id,
                label: r.code,
                description: r.room_categories?.name ?? undefined,
                keywords: `${r.code} ${r.room_categories?.name ?? ""} habitación`,
              }))}
            />
          </div>
          <button
            type="submit"
            className={buttonClass("secondary", "md")}
          >
            Ver
          </button>
        </form>

        {!selectedRoomId ? (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
            No hay habitaciones activas. Creá una desde{" "}
            <Link
              href={`/dashboard/${hotelId}/rooms`}
              className="text-accent-700 hover:underline"
            >
              Habitaciones
            </Link>
            .
          </p>
        ) : (
          <>
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              <div className="grid grid-cols-7 border-b border-stone-200 bg-brand-50">
                {["lun", "mar", "mié", "jue", "vie", "sáb", "dom"].map((d) => (
                  <div
                    key={d}
                    className="px-2 py-2 text-center text-xs font-medium text-stone-500"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthDays.map((date, idx) => {
                  const day = toISO(date);
                  const inMonth = date.getMonth() === currentMonth.getMonth();
                  const booking = bookingOn(selectedRoomId, day);
                  const block =
                    roomBlockOn(selectedRoomId, day) ??
                    blocks.find(
                      (b) =>
                        b.room_id == null &&
                        day >= b.check_in &&
                        day < b.check_out,
                    );
                  const weekend = date.getDay() === 0 || date.getDay() === 6;
                  return (
                    <div
                      key={`${day}-${idx}`}
                      data-room-id={selectedRoomId ?? undefined}
                      data-day={day}
                      className={`min-h-24 border-b border-r border-stone-100 p-1.5 ${
                        inMonth ? (weekend ? "bg-stone-50" : "bg-white") : "bg-stone-50/50"
                      }`}
                    >
                      <div
                        className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                          day === todayIso
                            ? "bg-brand-700 text-white"
                            : inMonth
                              ? "text-stone-700"
                              : "text-stone-400"
                        }`}
                      >
                        {date.getDate()}
                      </div>
                      {booking ? (
                        bookingSegment(booking, day, idx % 7, 7, true)
                      ) : block ? (
                        <div
                          title={`Bloqueo: ${block.reason}`}
                          className="flex h-6 items-center overflow-hidden rounded-md px-1 text-[11px] font-medium text-stone-800"
                          style={BLOCK_PATTERN}
                        >
                          <span className="truncate">Bloqueo</span>
                        </div>
                      ) : canCreateBooking ? (
                        <FreeCellLink
                          hotelId={hotelId}
                          roomId={selectedRoomId}
                          day={day}
                          className="block min-h-16 w-full rounded hover:bg-brand-50"
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-semibold text-stone-900">
                Reservas y bloqueos del mes ({selectedRoomBookings.length + selectedRoomBlocks.length})
              </h3>
              {selectedRoomBookings.length === 0 && selectedRoomBlocks.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-600">
                  Sin reservas ni bloqueos este mes.
                </p>
              ) : (
                <ul className="divide-y divide-stone-200 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
                  {selectedRoomBookings.map((b) => (
                    <li
                      key={`${b.bookingId ?? b.code ?? "occ"}-${b.checkIn}`}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                    >
                      <div>
                        <p className="font-medium">
                          {b.code ? `${b.code} · ${b.guestName ?? "—"}` : "Ocupada"}
                        </p>
                        <p className="text-sm text-stone-500">
                          {b.checkIn} → {b.checkOut} ·{" "}
                          {STATUS_LABEL[b.status] ?? b.status}
                        </p>
                      </div>
                      {canViewBookings && (b.bookingId || b.code) && (
                        <Link
                          href={
                            b.bookingId
                              ? `/dashboard/${hotelId}/bookings/cuenta/${b.bookingId}`
                              : `/dashboard/${hotelId}/bookings#booking-${b.code}`
                          }
                          className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-100"
                        >
                          Abrir reserva
                        </Link>
                      )}
                    </li>
                  ))}
                  {selectedRoomBlocks.map((block) => (
                    <li
                      key={block.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                    >
                      <div>
                        <p className="font-medium">
                          {block.room_id == null ? "Todo el hotel" : "Bloqueo"}
                        </p>
                        <p className="text-sm text-stone-500">
                          {block.reason} · {block.check_in} → {block.check_out}
                        </p>
                      </div>
                      {canEdit && (
                        <form action={deleteBlock}>
                          <input type="hidden" name="hotelId" value={hotelId} />
                          <input type="hidden" name="blockId" value={block.id} />
                          <ConfirmSubmit
                            look="button"
                            label="Eliminar bloqueo"
                            question={`¿Eliminar el bloqueo «${block.reason}» (${block.check_in} → ${block.check_out})? Las fechas vuelven a quedar libres.`}
                            confirmLabel="Sí, eliminar"
                          />
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </section>
    </div>
    </BookingInteractionProvider>
    </CalendarDragProvider>
  );
}
